// observabilidad/contexto.js - Contexto por petición (traza activa) con AsyncLocalStorage
const { AsyncLocalStorage } = require('async_hooks');
const almacen = new AsyncLocalStorage();
module.exports = {
    ejecutar: (ctx, fn) => almacen.run(ctx, fn),
    actual: () => almacen.getStore() || null
};
