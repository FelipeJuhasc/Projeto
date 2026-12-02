const { Pool } = require('pg');

const DATABASE_URL = 'postgresql://postgres:QMVdhaMu1Hq32vobnJ1lWRPO@connection-foam-claim-pooler.cedar.cloud.layerbase.dev/connection?sslmode=require';

const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// Helper básico para evitar SQL Injection nos nomes de tabelas/colunas
function validarIdentificador(nome) {
    if (!/^[a-zA-Z0-9_]+$/.test(nome)) {
        throw new Error(`Nome de tabela ou coluna inválido: ${nome}`);
    }
    return nome;
}

// Função 1: Conectar e testar conexão com o PostgreSQL
async function testarConexao() {
    try {
        const client = await pool.connect();
        client.release();
        console.log('Conexão com PostgreSQL realizada com sucesso!');
        return true;
    } catch (err) {
        console.error('Erro ao conectar no PostgreSQL:', err.message);
        return false;
    }
}

// Função 2: Buscar todos os registros de uma tabela
// Exemplo: buscarTodos('usuarios')
async function buscarTodos(tabela) {
    try {
        validarIdentificador(tabela);
        const result = await pool.query(`SELECT * FROM ${tabela} ORDER BY id ASC`);
        return result.rows;
    } catch (err) {
        console.error('Erro ao buscar registros:', err.message);
        throw err;
    }
}

// Função 3: Buscar por ID (Aceita o ID numérico sequencial 1, 2, 3...)
// Exemplo: buscarPorId('usuarios', 1)
async function buscarPorId(tabela, id) {
    try {
        validarIdentificador(tabela);
        const result = await pool.query(`SELECT * FROM ${tabela} WHERE id = $1`, [id]);
        return result.rows[0] || null;
    } catch (err) {
        console.error('Erro ao buscar por ID:', err.message);
        throw err;
    }
}

// Função 4: Inserir novo registro
// Exemplo: inserir('usuarios', { nome: 'Felipe', email: 'felipe@email.com' })
async function inserir(tabela, dados) {
    try {
        validarIdentificador(tabela);
        const colunas = Object.keys(dados);
        colunas.forEach(validarIdentificador);

        const valores = Object.values(dados);
        const placeholders = colunas.map((_, index) => `$${index + 1}`).join(', ');

        const sql = `
            INSERT INTO ${tabela} (${colunas.join(', ')})
            VALUES (${placeholders})
            RETURNING id
        `;

        const result = await pool.query(sql, valores);
        const novoId = result.rows[0].id;

        console.log(`Inserido com sucesso! ID: ${novoId}`);
        return novoId;
    } catch (err) {
        console.error('Erro ao inserir:', err.message);
        throw err;
    }
}

// Função 5: Atualizar registro por ID
// Exemplo: atualizar('usuarios', 1, { nome: 'Novo Nome' })
async function atualizar(tabela, id, dados) {
    try {
        validarIdentificador(tabela);
        const colunas = Object.keys(dados);
        if (colunas.length === 0) return 0;

        colunas.forEach(validarIdentificador);
        const valores = Object.values(dados);

        // Monta "coluna1 = $1, coluna2 = $2"
        const setClause = colunas
            .map((col, index) => `${col} = $${index + 1}`)
            .join(', ');

        const sql = `
            UPDATE ${tabela}
            SET ${setClause}
            WHERE id = $${colunas.length + 1}
        `;

        const result = await pool.query(sql, [...valores, id]);

        if (result.rowCount > 0) {
            console.log('Registro atualizado com sucesso!');
            return result.rowCount; // Equivalente a 1 linha afetada
        }
        console.log('Nenhum registro encontrado para atualizar.');
        return 0;
    } catch (err) {
        console.error('Erro ao atualizar:', err.message);
        throw err;
    }
}

// Função 6: Deletar registro por ID
// Exemplo: deletar('usuarios', 1)
async function deletar(tabela, id) {
    try {
        validarIdentificador(tabela);
        const result = await pool.query(`DELETE FROM ${tabela} WHERE id = $1`, [id]);

        if (result.rowCount > 0) {
            console.log('Registro deletado com sucesso!');
            return result.rowCount; // Equivalente a 1 linha deletada
        }
        console.log('Nenhum registro encontrado para deletar.');
        return 0;
    } catch (err) {
        console.error('Erro ao deletar:', err.message);
        throw err;
    }
}

// Função 7: Busca personalizada (com objeto de condições)
// Exemplo: buscarWhere('usuarios', { idade: 25, status: 'ativo' })
async function buscarWhere(tabela, condicoes = {}) {
    try {
        validarIdentificador(tabela);
        const colunas = Object.keys(condicoes);

        if (colunas.length === 0) {
            return await buscarTodos(tabela);
        }

        colunas.forEach(validarIdentificador);
        const valores = Object.values(condicoes);

        const whereClause = colunas
            .map((col, index) => `${col} = $${index + 1}`)
            .join(' AND ');

        const sql = `SELECT * FROM ${tabela} WHERE ${whereClause} ORDER BY id ASC`;
        const result = await pool.query(sql, valores);

        return result.rows;
    } catch (err) {
        console.error('Erro na busca personalizada:', err.message);
        throw err;
    }
}

// Função 8: Encerrar conexão
async function fecharConexao() {
    await pool.end();
    console.log('Conexão com PostgreSQL encerrada.');
}

module.exports = {
    testarConexao,
    buscarTodos,
    buscarPorId,
    inserir,
    atualizar,
    deletar,
    buscarWhere,
    fecharConexao,
    pool // Exportado caso precise rodar queries SQL manuais depois
};


/*const mongoose = require('mongoose');
const dns = require('dns');

dns.setServers(['1.1.1.1', '8.8.8.8']); // Configura servidores DNS confiáveis

// IMPORTANT: Replace this with your actual connection URI string
const MONGO_URI = 'mongodb+srv://felipejuhasc0_db_user:a1b2c3d4@conjunto.7d1bfau.mongodb.net/conexao?retryWrites=true&w=majority';

// Função 1: Conectar e testar conexão com o MongoDB
async function testarConexao() {
    try {
        // Mongoose manages its own internal connection pool automatically
        if (mongoose.connection.readyState === 0) {
            await mongoose.connect(MONGO_URI);
        }
        console.log('Conexão com MongoDB realizada com sucesso!');
        return true;
    } catch (err) {
        console.error('Erro ao conectar no MongoDB:', err.message);
        return false;
    }
}

// Função 2: Buscar todos os documentos de uma coleção
// Pass the Mongoose Model instead of a table name string
async function buscarTodos(Model) {
    try {
        const docs = await Model.find({});
        return docs;
    } catch (err) {
        console.error('Erro ao buscar documentos:', err.message);
        throw err;
    }
}

// Função 3: Buscar por ID (Aceita a string de ID hexadecimal padrão do MongoDB)
async function buscarPorId(Model, id) {
    try {
        const doc = await Model.findById(id);
        return doc;
    } catch (err) {
        console.error('Erro ao buscar por ID:', err.message);
        throw err;
    }
}

// Função 4: Inserir novo registro (Documento)
async function inserir(Model, dados) {
    try {
        const novoDocumento = new Model(dados);
        const result = await novoDocumento.save();
        
        console.log(`Inserido com sucesso! ID: ${result._id}`);
        return result._id;
    } catch (err) {
        console.error('Erro ao inserir:', err.message);
        throw err;
    }
}

// Função 5: Atualizar registro por ID
async function atualizar(Model, id, dados) {
    try {
        // { new: true } returns the updated document data instead of the old one
        const result = await Model.findByIdAndUpdate(id, dados, { new: true });
        
        if (result) {
            console.log(`Documento atualizado com sucesso!`);
            return 1; // Equivalente a 1 linha afetada
        }
        console.log(`Nenhum documento encontrado para atualizar.`);
        return 0;
    } catch (err) {
        console.error('Erro ao atualizar:', err.message);
        throw err;
    }
}

// Função 6: Deletar registro por ID
async function deletar(Model, id) {
    try {
        const result = await Model.findByIdAndDelete(id);
        
        if (result) {
            console.log(`Documento deletado com sucesso!`);
            return 1; // Equivalente a 1 linha deletada
        }
        console.log(`Nenhum documento encontrado para deletar.`);
        return 0;
    } catch (err) {
        console.error('Erro ao deletar:', err.message);
        throw err;
    }
}

// Função 7: Busca personalizada (com query object customizado do MongoDB)
// Exemplo de uso: buscarWhere(UsuarioModel, { idade: 25, status: 'ativo' })
async function buscarWhere(Model, condicoes = {}) {
    try {
        const docs = await Model.find(condicoes);
        return docs;
    } catch (err) {
        console.error('Erro na busca personalizada:', err.message);
        throw err;
    }
}

// Função 8: Encerrar conexão
async function fecharConexao() {
    await mongoose.connection.close();
    console.log('Conexão com MongoDB encerrada.');
}

// Exportar todas as funções
module.exports = {
    testarConexao,
    buscarTodos,
    buscarPorId,
    inserir,
    atualizar,
    deletar,
    buscarWhere,
    fecharConexao
};*/
