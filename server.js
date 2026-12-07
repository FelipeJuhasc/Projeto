const express = require('express');
const cors = require('cors');
const path = require('path'); 
const cron = require('node-cron');
const db = require('./banco.js'); // Your PostgreSQL banco.js file

const app = express();

// 1. GLOBAL MIDDLEWARES
app.use(cors({
    origin: '*', 
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type']
}));
app.use(express.json()); 

// =================================================================
// 2. AUTOMAÇÃO MENSAL (CRON)
// =================================================================
async function executarRotacaoAutomaticaMensal() {
    console.log(`[AUTOMAÇÃO REAL] ${new Date().toISOString()} - Iniciando rotação mensal automática de cronogramas...`);
    try {
        const cursos = await db.buscarTodos('cursos');
        
        for (let curso of cursos) {
            // Caso o Postgres retorne string ou array JSONB
            const disciplinas = typeof curso.disciplinas === 'string' 
                ? JSON.parse(curso.disciplinas) 
                : curso.disciplinas;

            if (!disciplinas || disciplinas.length <= 1) continue;

            const posicoesFixas = disciplinas.filter(d => d.fixa).map(d => d.ordem);
            const totalDisciplinas = disciplinas.length;
            let naoFixas = disciplinas.filter(d => !d.fixa);

            naoFixas.forEach(d => {
                let novaOrdem = d.ordem - 1;
                if (novaOrdem < 1) novaOrdem = totalDisciplinas;
                d.ordem = novaOrdem;
            });

            let houveColisao;
            do {
                houveColisao = false;
                naoFixas.forEach(d => {
                    if (posicoesFixas.includes(d.ordem)) {
                        d.ordem = d.ordem - 1;
                        if (d.ordem < 1) d.ordem = totalDisciplinas;
                        houveColisao = true;
                    }
                });
            } while (houveColisao);

            const todasAtualizadas = [
                ...disciplinas.filter(d => d.fixa),
                ...naoFixas
            ];

            todasAtualizadas.sort((a, b) => a.ordem - b.ordem);
            
            let ordemEsperada = 1;
            todasAtualizadas.forEach(d => {
                d.ordem = ordemEsperada++;
            });

            // Salva o array atualizado na coluna JSONB 'disciplinas'
            await db.atualizar('cursos', curso._id, { 
                disciplinas: JSON.stringify(todasAtualizadas) 
            });

            console.log(`[AUTOMAÇÃO] Curso ID ${curso._id} rotacionado com sucesso via calendário real.`);
        }
        console.log("[AUTOMAÇÃO REAL] Todos os cronogramas foram atualizados para o novo mês.");
    } catch (err) {
        console.error("[ERRO CRÍTICO AUTOMAÇÃO]:", err.message);
    }
}

// Todo dia 1º de cada mês, às 00:01 da manhã
cron.schedule('1 0 1 * *', async () => {
    await executarRotacaoAutomaticaMensal();
}, {
    scheduled: true,
    timezone: "America/Sao_Paulo"
});

// =================================================================
// 3. LOGIN ROUTE
// =================================================================
app.post('/api/login', async (req, res) => {
    try {
        const { login, senha } = req.body;
        const resultados = await db.buscarWhere('usuarios', { login: login, senha: senha });
        const usuarioEncontrado = resultados[0];

        if (usuarioEncontrado) {
            res.json({ 
                success: true, 
                message: 'Autenticado com sucesso!',
                permissao: usuarioEncontrado.permissao 
            });
        } else {
            res.status(401).json({ success: false, message: 'Usuário ou senha inválidos.' });
        }
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// =================================================================
// 4. USUARIOS CRUD
// =================================================================
app.get('/api/usuarios', async (req, res) => {
    try {
        const termo = req.query.termo || '';
        
        if (termo) {
            // Busca case-insensitive no PostgreSQL (substitui o $regex do Mongo)
            const result = await db.pool.query(
                'SELECT * FROM usuarios WHERE login ILIKE $1 ORDER BY _id ASC',
                [`%${termo}%`]
            );
            return res.json(result.rows);
        }

        const usuarios = await db.buscarTodos('usuarios');
        res.json(usuarios);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/usuarios/:id', async (req, res) => {
    try {
        const usuario = await db.buscarPorId('usuarios', req.params.id);
        res.json(usuario);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/usuarios', async (req, res) => {
    try {
        const novoId = await db.inserir('usuarios', req.body);
        res.json({ _id: novoId, ...req.body });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/usuarios/:id', async (req, res) => {
    try {
        await db.atualizar('usuarios', req.params.id, req.body);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/usuarios/:id', async (req, res) => {
    try {
        await db.deletar('usuarios', req.params.id);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


// ** NOTE: Keep your Professor, Disciplina, and Curso endpoints placed right here **

// =================================================================
// 4. STATIC FRONTEND ROUTING (Always keep at the absolute bottom!)
// =================================================================
app.use(express.static(__dirname)); 
app.use('/view', express.static(path.join(__dirname, 'view')));
app.use('/controller', express.static(path.join(__dirname, 'controller')));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// =================================================================
// ROTAS DA API PARA PROFESSOR (POSTGRESQL)
// =================================================================
app.get('/api/professores', async (req, res) => {
    try {
        const termo = req.query.termo || '';
        
        if (termo) {
            // Busca por nome (case-insensitive) no PostgreSQL
            const result = await db.pool.query(
                'SELECT * FROM professores WHERE nome ILIKE $1 ORDER BY _id ASC',
                [`%${termo}%`]
            );
            return res.json(result.rows);
        }

        const professores = await db.buscarTodos('professores');
        res.json(professores);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// NOVA ROTA: Retorna apenas os docentes aptos para novos agendamentos
app.get('/api/professores/ativos', async (req, res) => {
    try {
        const professoresAtivos = await db.buscarWhere('professores', { ativo: true });
        res.json(professoresAtivos);
    } catch (err) {
        console.error('Erro ao buscar professores ativos para o dropdown:', err.message);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/professores/:id', async (req, res) => {
    try {
        const professor = await db.buscarPorId('professores', req.params.id);
        res.json(professor);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/professores', async (req, res) => {
    try {
        const novoId = await db.inserir('professores', req.body);
        res.json({ _id: novoId, ...req.body });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/professores/:id', async (req, res) => {
    try {
        await db.atualizar('professores', req.params.id, req.body);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/professores/:id', async (req, res) => {
    try {
        await db.deletar('professores', req.params.id);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
{}

// =================================================================
// SCHEMA E MODELO DE DISCIPLINA
// =================================================================
app.get('/api/disciplinas', async (req, res) => {
    try {
        const { termo, dtIni, dtFim } = req.query;
        const condicoes = [];
        const valores = [];

        // 1. Filtro por código da disciplina (case-insensitive)
        if (termo && termo !== '[object Object]' && termo !== 'undefined') {
            valores.push(`%${termo}%`);
            condicoes.push(`"CodDisc" ILIKE $${valores.length}`);
        }

        // 2. Filtro estrito de datas
        if (dtIni && dtIni.trim() !== "" && dtIni !== "undefined" && dtIni !== "[object Object]") {
            const dateStart = new Date(dtIni);
            if (!isNaN(dateStart)) {
                valores.push(dateStart);
                condicoes.push(`"DTfim" >= $${valores.length}`);
            }
        }

        if (dtFim && dtFim.trim() !== "" && dtFim !== "undefined" && dtFim !== "[object Object]") {
            const dateEnd = new Date(dtFim);
            if (!isNaN(dateEnd)) {
                valores.push(dateEnd);
                condicoes.push(`"DTini" <= $${valores.length}`);
            }
        }

        const whereClause = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
        const sql = `SELECT * FROM disciplinas ${whereClause} ORDER BY _id ASC`;

        console.log("[DIAGNÓSTICO] Executando SQL:", sql, valores);

        const result = await db.pool.query(sql, valores);

        // Mapeamento de compatibilidade para a View (mantendo id e _id)
        const disciplinasFormatadas = result.rows.map(d => ({
            id: d._id.toString(),
            _id: d._id.toString(),
            CodDisc: d.CodDisc,
            DTini: d.DTini,
            DTfim: d.DTfim,
            N: d.N,
            CargH: d.CargH,
            Controle: d.Controle,
            Obrig: d.Obrig,
            MatProf: d.MatProf
        }));

        console.log(`[DIAGNÓSTICO] Sucesso! Enviando ${disciplinasFormatadas.length} disciplinas para a View.`);
        res.json(disciplinasFormatadas);

    } catch (err) {
        console.error('Erro crítico na rota de disciplinas:', err.message);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/disciplinas/:id', async (req, res) => {
    try {
        const disciplina = await db.buscarPorId('disciplinas', req.params.id);
        res.json(disciplina);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/disciplinas', async (req, res) => {
    try {
        // Como as colunas têm letras maiúsculas, usamos aspas duplas no INSERT
        const { CodDisc, DTini, DTfim, N, CargH, Controle, Obrig, MatProf } = req.body;
        const sql = `
            INSERT INTO disciplinas ("CodDisc", "DTini", "DTfim", "N", "CargH", "Controle", "Obrig", "MatProf")
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING _id
        `;
        const valores = [CodDisc, DTini, DTfim, N, CargH, Controle, Obrig ?? true, MatProf];
        const result = await db.pool.query(sql, valores);
        const novoId = result.rows[0]._id;

        res.json({ _id: novoId, id: novoId.toString(), ...req.body });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/disciplinas/:id', async (req, res) => {
    try {
        const colunas = Object.keys(req.body);
        if (colunas.length === 0) return res.json({ success: true });

        const valores = Object.values(req.body);
        // Envolve o nome das colunas em aspas duplas para preservar maiúsculas/minúsculas
        const setClause = colunas
            .map((col, index) => `"${col}" = $${index + 1}`)
            .join(', ');

        const sql = `UPDATE disciplinas SET ${setClause} WHERE _id = $${colunas.length + 1}`;
        await db.pool.query(sql, [...valores, req.params.id]);

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/disciplinas/:id', async (req, res) => {
    try {
        await db.deletar('disciplinas', req.params.id);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});



    // =================================================================
// SCHEMA E MODELO DE CURSO
// =================================================================
// =================================================================
// HELPER: Simula o .populate('disciplinas.disciplinaId') do Mongoose
// =================================================================
async function popularDisciplinasDoCurso(curso) {
    const lista = typeof curso.disciplinas === 'string'
        ? JSON.parse(curso.disciplinas)
        : (curso.disciplinas || []);

    if (lista.length === 0) return [];

    // Extrai os IDs numéricos das disciplinas vinculadas
    const ids = lista
        .map(item => Number(item.disciplinaId?._id || item.disciplinaId))
        .filter(id => !isNaN(id) && id > 0);

    if (ids.length === 0) return lista;

    const result = await db.pool.query(
        'SELECT * FROM disciplinas WHERE _id = ANY($1::int[])',
        [ids]
    );

    const mapaDisciplinas = {};
    result.rows.forEach(d => {
        mapaDisciplinas[d._id] = {
            ...d,
            id: d._id.toString()
        };
    });

    return lista.map(item => {
        const rawId = Number(item.disciplinaId?._id || item.disciplinaId);
        return {
            ...item,
            disciplinaId: mapaDisciplinas[rawId] || item.disciplinaId
        };
    });
}

// =================================================================
// ROTAS DA API PARA CURSO (POSTGRESQL)
// =================================================================
app.get('/api/cursos', async (req, res) => {
    try {
        const { termo, dtIni, dtFim } = req.query;
        const condicoes = [];
        const valores = [];

        // 1. Filtro textual por instituição ou nome do curso
        if (termo && termo !== '[object Object]' && termo !== 'undefined') {
            valores.push(`%${termo}%`);
            condicoes.push(`"CursoInst" ILIKE $${valores.length}`);
        }

        // 2. Filtro lógico para cruzamento de período de calendário real
        if (dtIni && dtIni.trim() !== "" && dtIni !== "undefined") {
            const dateStart = new Date(dtIni);
            if (!isNaN(dateStart)) {
                valores.push(dateStart);
                condicoes.push(`"FimMat" >= $${valores.length}`);
            }
        }
        if (dtFim && dtFim.trim() !== "" && dtFim !== "undefined") {
            const dateEnd = new Date(dtFim);
            if (!isNaN(dateEnd)) {
                valores.push(dateEnd);
                condicoes.push(`"IniMat" <= $${valores.length}`);
            }
        }

        const whereClause = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
        const sql = `SELECT * FROM cursos ${whereClause} ORDER BY _id ASC`;

        console.log("[DIAGNÓSTICO CURSOS] Executando SQL:", sql, valores);

        const result = await db.pool.query(sql, valores);

        // Popula as disciplinas de cada curso
        const cursosFormatados = await Promise.all(result.rows.map(async (c) => {
            const disciplinasPopuladas = await popularDisciplinasDoCurso(c);
            return {
                id: c._id.toString(),
                _id: c._id.toString(),
                CursoInst: c.CursoInst,
                DTiniIncs: c.DTiniIncs,
                DTfimInsc: c.DTfimInsc,
                CargaH: c.CargaH,
                CargaHTCC: c.CargaHTCC,
                Codiesde: c.Codiesde,
                Gradeiesde: c.Gradeiesde,
                IniImediato: c.IniImediato,
                IniMat: c.IniMat,
                FimMat: c.FimMat,
                Matcoord: c.Matcoord,
                PasSeg: c.PasSeg,
                disciplinas: disciplinasPopuladas
            };
        }));

        res.json(cursosFormatados);
    } catch (err) {
        console.error('Erro na rota de listagem de cursos filtrados:', err.message);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/cursos/:id', async (req, res) => {
    try {
        const curso = await db.buscarPorId('cursos', req.params.id);
        if (!curso) return res.status(404).json({ error: 'Curso não encontrado.' });

        curso.id = curso._id.toString();
        curso.disciplinas = await popularDisciplinasDoCurso(curso);
        res.json(curso);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/cursos/:cursoId/rotacionar-cronograma', async (req, res) => {
    try {
        const { cursoId } = req.params;
        const curso = await db.buscarPorId('cursos', cursoId);
        if (!curso) return res.status(404).json({ success: false, message: 'Curso não encontrado.' });

        let disciplinas = typeof curso.disciplinas === 'string'
            ? JSON.parse(curso.disciplinas)
            : (curso.disciplinas || []);

        if (disciplinas.length <= 1) {
            curso.disciplinas = await popularDisciplinasDoCurso(curso);
            return res.json({ success: true, message: 'Quantidade insuficiente de disciplinas para rotacionar.', curso });
        }

        // 1. Mapeia e separa as posições que estão ocupadas por disciplinas FIXAS
        const posicoesFixas = disciplinas.filter(d => d.fixa).map(d => d.ordem);
        const totalDisciplinas = disciplinas.length;

        // 2. Cria uma lista das disciplinas que PODEM rodar (não-fixas)
        let naoFixas = disciplinas.filter(d => !d.fixa);

        // 3. Aplica a rotação lógica descendo 1 posição e jogando o 1 para o final
        naoFixas.forEach(d => {
            let novaOrdem = d.ordem - 1;
            if (novaOrdem < 1) {
                novaOrdem = totalDisciplinas;
            }
            d.ordem = novaOrdem;
        });

        // 4. Resolve colisões com posições fixas
        let houveColisao;
        do {
            houveColisao = false;
            naoFixas.forEach(d => {
                if (posicoesFixas.includes(d.ordem)) {
                    d.ordem = d.ordem - 1;
                    if (d.ordem < 1) d.ordem = totalDisciplinas;
                    houveColisao = true;
                }
            });
        } while (houveColisao);

        // 5. Junta novamente o array atualizado de fixas e não-fixas
        const todasAtualizadas = [
            ...disciplinas.filter(d => d.fixa),
            ...naoFixas
        ];

        // Ordena para garantir integridade numérica de 1 até o total
        todasAtualizadas.sort((a, b) => a.ordem - b.ordem);
        
        let ordemEsperada = 1;
        todasAtualizadas.forEach(d => {
            // Garante que salva apenas o ID numérico da disciplina no JSONB
            d.disciplinaId = Number(d.disciplinaId?._id || d.disciplinaId);
            d.ordem = ordemEsperada++;
        });

        // Salva as novas ordens de rotação no PostgreSQL
        await db.atualizar('cursos', cursoId, {
            disciplinas: JSON.stringify(todasAtualizadas)
        });

        const cursoFinal = await db.buscarPorId('cursos', cursoId);
        cursoFinal.id = cursoFinal._id.toString();
        cursoFinal.disciplinas = await popularDisciplinasDoCurso(cursoFinal);

        res.json({ success: true, curso: cursoFinal });

    } catch (err) {
        console.error('Erro ao rotacionar cronograma:', err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});




// 1. ROTA DE VÍNCULO ATUALIZADA (Calcula a ordem automaticamente)
// 1. VINCULAR DISCIPLINA AO CRONOGRAMA DO CURSO
app.post('/api/cursos/:cursoId/vincular-disciplina', async (req, res) => {
    try {
        const { cursoId } = req.params;
        const { disciplinaId } = req.body;
        const discIdNum = Number(disciplinaId);

        const cursoExistente = await db.buscarPorId('cursos', cursoId);
        if (!cursoExistente) {
            return res.status(404).json({ success: false, message: 'Curso não encontrado.' });
        }

        let disciplinas = typeof cursoExistente.disciplinas === 'string'
            ? JSON.parse(cursoExistente.disciplinas)
            : (cursoExistente.disciplinas || []);

        // Verifica se a disciplina já está no cronograma deste curso
        const jaExiste = disciplinas.some(d => Number(d.disciplinaId?._id || d.disciplinaId) === discIdNum);
        if (jaExiste) {
            return res.json({ success: true, message: 'Disciplina já agendada.' });
        }

        // Calcula o próximo número da ordem (maior ordem atual + 1)
        const maiorOrdem = disciplinas.reduce((max, d) => d.ordem > max ? d.ordem : max, 0);
        const proximaOrdem = maiorOrdem + 1;

        // Insere a nova estrutura com ID numérico, ordem e flag padrão (false/não fixa)
        disciplinas.push({
            disciplinaId: discIdNum,
            ordem: proximaOrdem,
            fixa: false
        });

        await db.atualizar('cursos', cursoId, {
            disciplinas: JSON.stringify(disciplinas)
        });

        const cursoAtualizado = await db.buscarPorId('cursos', cursoId);
        cursoAtualizado.id = cursoAtualizado._id.toString();
        cursoAtualizado.disciplinas = await popularDisciplinasDoCurso(cursoAtualizado);

        res.json({ success: true, curso: cursoAtualizado });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 2. EDITAR A ORDEM (ROTAÇÃO) E A FLAG FIXA DE UMA DISCIPLINA NO CRONOGRAMA
app.put('/api/cursos/:cursoId/disciplinas/:disciplinaId/propriedades', async (req, res) => {
    try {
        const { cursoId, disciplinaId } = req.params;
        const { ordem, fixa } = req.body;
        const discIdNum = Number(disciplinaId);

        const cursoExistente = await db.buscarPorId('cursos', cursoId);
        if (!cursoExistente) {
            return res.status(404).json({ success: false, message: 'Curso não encontrado.' });
        }

        let disciplinas = typeof cursoExistente.disciplinas === 'string'
            ? JSON.parse(cursoExistente.disciplinas)
            : (cursoExistente.disciplinas || []);

        // Atualiza os campos específicos do objeto interno do array
        disciplinas = disciplinas.map(d => {
            const currentId = Number(d.disciplinaId?._id || d.disciplinaId);
            if (currentId === discIdNum) {
                return {
                    ...d,
                    disciplinaId: currentId,
                    ordem: Number(ordem),
                    fixa: Boolean(fixa)
                };
            }
            return d;
        });

        await db.atualizar('cursos', cursoId, {
            disciplinas: JSON.stringify(disciplinas)
        });

        const cursoAtualizado = await db.buscarPorId('cursos', cursoId);
        cursoAtualizado.id = cursoAtualizado._id.toString();
        cursoAtualizado.disciplinas = await popularDisciplinasDoCurso(cursoAtualizado);

        res.json({ success: true, curso: cursoAtualizado });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 3. DESVINCULAR DISCIPLINA DO CRONOGRAMA
app.post('/api/cursos/:cursoId/desvincular-disciplina', async (req, res) => {
    try {
        const { cursoId } = req.params;
        const { disciplinaId } = req.body;
        const discIdNum = Number(disciplinaId);

        const cursoExistente = await db.buscarPorId('cursos', cursoId);
        if (!cursoExistente) {
            return res.status(404).json({ success: false, message: 'Curso não encontrado.' });
        }

        let disciplinas = typeof cursoExistente.disciplinas === 'string'
            ? JSON.parse(cursoExistente.disciplinas)
            : (cursoExistente.disciplinas || []);

        // Filtra removendo a disciplina correspondente
        disciplinas = disciplinas.filter(d => {
            const currentId = Number(d.disciplinaId?._id || d.disciplinaId || d);
            return currentId !== discIdNum;
        });

        await db.atualizar('cursos', cursoId, {
            disciplinas: JSON.stringify(disciplinas)
        });

        const cursoAtualizado = await db.buscarPorId('cursos', cursoId);
        cursoAtualizado.id = cursoAtualizado._id.toString();
        cursoAtualizado.disciplinas = await popularDisciplinasDoCurso(cursoAtualizado);

        res.json({ success: true, curso: cursoAtualizado });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 4. CRUD PRINCIPAL DE CURSOS (Com aspas duplas para colunas PascalCase/camelCase)
app.post('/api/cursos', async (req, res) => {
    try {
        const dados = { ...req.body };
        if (dados.disciplinas && typeof dados.disciplinas !== 'string') {
            dados.disciplinas = JSON.stringify(dados.disciplinas);
        } else if (!dados.disciplinas) {
            dados.disciplinas = '[]';
        }

        const colunas = Object.keys(dados);
        const valores = Object.values(dados);
        const colsSql = colunas.map(col => `"${col}"`).join(', ');
        const placeholders = colunas.map((_, idx) => `$${idx + 1}`).join(', ');

        const sql = `INSERT INTO cursos (${colsSql}) VALUES (${placeholders}) RETURNING _id`;
        const result = await db.pool.query(sql, valores);
        const novoId = result.rows[0]._id;

        res.json({ _id: novoId, id: novoId.toString(), ...req.body });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/cursos/:id', async (req, res) => {
    try {
        const dados = { ...req.body };
        // Evita tentar sobrescrever a chave primária
        delete dados._id;
        delete dados.id;

        if (dados.disciplinas && typeof dados.disciplinas !== 'string') {
            dados.disciplinas = JSON.stringify(dados.disciplinas);
        }

        const colunas = Object.keys(dados);
        if (colunas.length === 0) return res.json({ success: true });

        const valores = Object.values(dados);
        const setClause = colunas
            .map((col, idx) => `"${col}" = $${idx + 1}`)
            .join(', ');

        const sql = `UPDATE cursos SET ${setClause} WHERE _id = $${colunas.length + 1}`;
        await db.pool.query(sql, [...valores, req.params.id]);

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/cursos/:id', async (req, res) => {
    try {
        await db.deletar('cursos', req.params.id);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// =================================================================
// 5. SERVER RUNTIME ENGINE INITIALIZATION
// =================================================================
const PORT = process.env.PORT || 3000;

async function iniciarSistema() {
    try {
        // Force establish database pool pipeline connection first
        await db.testarConexao();
        
        // Start processing network server traffic streams
        app.listen(PORT, () => console.log(`Servidor rodando com sucesso na porta ${PORT}`));
    } catch (error) {
        console.error("Erro crítico na inicialização do ecossistema:", error.message);
    }
}

iniciarSistema();
