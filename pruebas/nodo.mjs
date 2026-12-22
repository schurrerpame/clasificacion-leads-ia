// Ejecuta el código de un nodo tal como está en el JSON del flujo.
// Así no hay una segunda copia: si cambias un nodo en n8n y exportas, se prueba lo nuevo.
import { readFileSync } from 'node:fs';

const flujo = JSON.parse(readFileSync(new URL('../n8n/clasificar-leads.json', import.meta.url), 'utf8'));

export const buscarNodo = (nombre) => {
  const nodo = flujo.nodes.find((n) => n.name === nombre);
  if (!nodo) throw new Error(`No existe el nodo "${nombre}"`);
  return nodo;
};

export const { config } = JSON.parse(buscarNodo('Configuración').parameters.jsonOutput);

export function ejecutar(nombre, entrada, anteriores = {}) {
  const envolver = (json) => ({ first: () => ({ json }) });
  const $ = (nodo) => envolver(anteriores[nodo]);
  const codigo = new Function('$input', '$', '$execution', buscarNodo(nombre).parameters.jsCode);
  return codigo(envolver(entrada), $, { id: '1' })[0].json;
}

// Recorre los nodos previos a la llamada, igual que el flujo.
export function hastaReglas(cuerpo) {
  const datos = ejecutar('Revisar y separar datos', { body: cuerpo }, { Configuración: { config } });
  return ejecutar('Reglas primero', datos);
}
