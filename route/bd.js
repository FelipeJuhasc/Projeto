const { Pool } = require('pg');

const connectionString = 'postgresql://postgres:QMVdhaMu1Hq32vobnJ1lWRPO@connection-foam-claim-pooler.cedar.cloud.layerbase.dev/connection?sslmode=require';

const pool = new Pool({
  connectionString: connectionString,
  ssl: {
    rejectUnauthorized: false // Required for most cloud-hosted Postgres instances
  }
});

// Optional: Test the connection immediately on startup
pool.connect((err, client, release) => {
  if (err) {
    return console.error('Error acquiring client', err.stack);
  }
  console.log('Connected to PostgreSQL successfully!');
  release();
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};


/*const mongoose = require('mongoose');
const dns = require('dns');

dns.setServers(['1.1.1.1', '8.8.8.8']); // Configura servidores DNS confiáveis

// Função para testar a conexão com o banco de dados
const connectdb = async () => {
    await mongoose.connect('mongodb+srv://felipejuhasc0_db_user:a1b2c3d4@conjunto.7d1bfau.mongodb.net/')
    console.log(mongoose.connection.host);
}

connectdb();*/

