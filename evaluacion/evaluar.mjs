// Pasa los casos de leads.json por el mismo código y la misma petición que usa n8n
// y cuenta cuántas veces coincide con lo que contestaría una persona.
// Uso: npm run evaluar [-- modelo]
// Llama a la API con fetch, sin SDK, para enviar exactamente el mismo cuerpo que n8n.
import { readFileSync, writeFileSync } from 'node:fs';
import { buscarNodo, config, ejecutar, hastaReglas } from '../pruebas/nodo.mjs';

// Dólares por millón de tokens [entrada, salida]. Diciembre de 2026: revísalos en la web de Anthropic.
const PRECIOS = {
  'claude-opus-5-6': [4, 20],
  'claude-sonnet-5-6': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};
const A_LA_VEZ = 4;

const clave = process.env.ANTHROPIC_API_KEY;
const modelo = process.argv[2] ?? config.modelo;
const url = process.env.CLAUDE_URL ?? config.api_url;
if (!clave) {
  console.error('Falta ANTHROPIC_API_KEY. Copia .env.example como .env y pon ahí tu clave.');
  process.exit(1);
}

const version = buscarNodo('Claude clasifica').parameters.headerParameters.parameters[0].value;
const casos = JSON.parse(readFileSync(new URL('./leads.json', import.meta.url), 'utf8'));

async function llamar(peticion) {
  for (let intento = 1; ; intento += 1) {
    const respuesta = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': version },
      body: JSON.stringify(peticion),
      signal: AbortSignal.timeout(60_000),
    });
    if (respuesta.ok) return respuesta.json();
    const detalle = await respuesta.text();
    const pasajero = respuesta.status === 429 || respuesta.status >= 500;
    if (!pasajero || intento === 3) throw new Error(`La API responde ${respuesta.status}: ${detalle}`);
    await new Promise((listo) => setTimeout(listo, 3000 * intento));
  }
}

async function evaluar(caso) {
  const datos = hastaReglas({ nombre: caso.nombre, email: 'prueba@example.com', mensaje: caso.mensaje });
  let { clasificacion } = datos;
  let uso = null;
  let segundos = 0;
  if (!clasificacion) {
    const { peticion } = ejecutar('Preparar petición', { ...datos, config: { ...config, modelo } });
    const inicio = Date.now();
    const respuesta = await llamar(peticion);
    segundos = (Date.now() - inicio) / 1000;
    uso = respuesta.usage;
    ({ clasificacion } = ejecutar('Comprobar respuesta', respuesta, { 'Anotar acuse': datos }));
  }
  return { caso, clasificacion, uso, segundos };
}

const resultados = [];
try {
  for (let i = 0; i < casos.length; i += A_LA_VEZ) {
    resultados.push(...await Promise.all(casos.slice(i, i + A_LA_VEZ).map(evaluar)));
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const aciertos = (campo) => resultados.filter((r) => r.clasificacion[campo] === r.caso[campo]).length;
const conModelo = resultados.filter((r) => r.uso);
const suma = (campo) => conModelo.reduce((total, r) => total + r.uso[campo], 0);
const [entrada, salida] = [suma('input_tokens'), suma('output_tokens')];

for (const { caso, clasificacion: c } of resultados) {
  if (c.tipo === caso.tipo && c.urgencia === caso.urgencia) continue;
  console.log(`#${caso.id} esperaba ${caso.tipo}/${caso.urgencia}, sale ${c.tipo}/${c.urgencia} (${c.motivo})`);
  console.log(`   ${caso.mensaje}\n`);
}

console.log(`Modelo:            ${modelo}`);
console.log(`Tipo correcto:     ${aciertos('tipo')} de ${casos.length}`);
console.log(`Urgencia correcta: ${aciertos('urgencia')} de ${casos.length}`);
console.log(`Sin usar modelo:   ${casos.length - conModelo.length}`);
console.log(`Tiempo medio:      ${(conModelo.reduce((t, r) => t + r.segundos, 0) / conModelo.length).toFixed(1)} s`);
console.log(`Tokens:            ${entrada} de entrada, ${salida} de salida`);
if (PRECIOS[modelo]) {
  const dolares = (entrada * PRECIOS[modelo][0] + salida * PRECIOS[modelo][1]) / 1e6;
  console.log(`Coste:             ${dolares.toFixed(4)} $ (${(dolares / conModelo.length * 1000).toFixed(2)} $ por cada 1.000 consultas)`);
}

writeFileSync(
  new URL(`./resultados-${modelo}.json`, import.meta.url),
  JSON.stringify(resultados.map(({ caso, clasificacion, uso, segundos }) => ({ id: caso.id, esperado: [caso.tipo, caso.urgencia], clasificacion, uso, segundos })), null, 2),
);
