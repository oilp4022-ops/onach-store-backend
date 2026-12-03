const mysql = require('mysql2/promise');
require('dotenv').config({ quiet: true });
const metricas = () => require('./observabilidad/metricas');

/**
 * Configuración de conexión según el entorno (local, pruebas, preproducción, producción).
 * DB_SSL=true activa TLS, requerido por proveedores administrados (TiDB Cloud, Aiven…).
 * DB_CA_CERT (opcional) contiene el certificado de la CA en PEM para verificar el servidor.
 */
function configuracion() {
    // TLS verificado con las CA del sistema (TiDB Cloud usa certificados públicos);
    // DB_CA_CERT permite indicar una CA propia en PEM (p. ej. Aiven).
    const ssl = String(process.env.DB_SSL || '').toLowerCase() === 'true'
        ? { minVersion: 'TLSv1.2', rejectUnauthorized: true, ...(process.env.DB_CA_CERT ? { ca: process.env.DB_CA_CERT.replace(/\\n/g, '\n') } : {}) }
        : undefined;
    return {
        host: process.env.DB_HOST || '127.0.0.1',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || process.env.DB_PASS || '',
        database: process.env.DB_NAME || 'onachus',
        port: parseInt(process.env.DB_PORT, 10) || 3306,
        ssl,
        waitForConnections: true,
        connectionLimit: parseInt(process.env.DB_POOL_SIZE, 10) || 10,
        queueLimit: 0
    };
}

class Database {
    constructor() {
        if (!Database.instance) {
            this.pool = mysql.createPool(configuracion());
            Database.instance = this;
        }
        return Database.instance;
    }

    static getInstance() {
        if (!Database.instance) {
            Database.instance = new Database();
        }
        return Database.instance;
    }

    async query(sql, params) {
        const inicio = process.hrtime.bigint();
        const operacion = String(sql).trim().split(/\s+/)[0].toUpperCase();
        try {
            const [results] = await this.pool.execute(sql, params);
            return results;
        } catch (err) {
            metricas().dbErrores.inc({ operation: operacion, code: err.code || 'desconocido' });
            throw err;
        } finally {
            metricas().dbDuracion.observe({ operation: operacion }, Number(process.hrtime.bigint() - inicio) / 1e9);
        }
    }

    /**
     * Ejecuta fn(tx) dentro de una transacción. tx.query tiene la misma firma que query().
     * Si fn lanza un error se hace ROLLBACK; si no, COMMIT.
     */
    async transaction(fn) {
        const conn = await this.pool.getConnection();
        const tx = { query: async (sql, params) => (await conn.execute(sql, params))[0] };
        try {
            await conn.beginTransaction();
            const resultado = await fn(tx);
            await conn.commit();
            return resultado;
        } catch (err) {
            await conn.rollback().catch(() => {});
            throw err;
        } finally {
            conn.release();
        }
    }
}

Database.configuracion = configuracion;
module.exports = Database;
