/**
 * Módulo vazio. O satellite.js 7 traz versões WebAssembly (com threads) que não
 * usamos; o Turbopack trava ao empacotá-las, então apontamos esses imports para cá
 * (ver `turbopack.resolveAlias` em next.config.ts). Usamos só a versão em JavaScript.
 */
const unavailable = () => {
  throw new Error("WebAssembly do satellite.js desativado nesta aplicação.");
};
export default unavailable;
