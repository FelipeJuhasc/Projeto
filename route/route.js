/**
 * Router simples — sem ES modules, funciona direto no browser via file://
 *
 *  View  --enviar(rota, dados)-->  Router  --executa-->  Controller  -->  Model
 */
/*class Router {
    constructor() {
        this._rotas = {};
    }

    registrar(nomeRota, callback) {
        this._rotas[nomeRota] = callback;
    }

        async enviar(nomeRota, dados) {
        const callback = this._rotas[nomeRota];
        if (!callback) {
            console.error(`[Router] Rota "${nomeRota}" não encontrada.`);
            return null;
        }
        // Added 'await' to support async controller methods
        return await callback(dados); 
    }

}

// Singleton global acessível por todos os scripts
window.router = new Router();*/

const db = require('./bd'); // Adjust path if needed

// Example: Creating a table with 1, 2, 3 auto-incrementing IDs
async function createUsersTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(100) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL
    );
  `);
}

// Example: Querying a user for login
async function getUser(username) {
  const result = await db.query('SELECT * FROM users WHERE username = $1', [username]);
  return result.rows[0];
}
