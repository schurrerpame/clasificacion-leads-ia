// Imita la API de Claude para probar el flujo sin clave y sin gastar.
// No clasifica: devuelve siempre lo mismo o falla a propósito.
// Uso: node pruebas/claude-simulado.mjs [caso] [puerto]
import { createServer } from 'node:http';

const [caso = 'bien', puerto = '4010'] = process.argv.slice(2);
const texto = (valor) => [{ type: 'text', text: valor }];
const bueno = JSON.stringify({
  tipo: 'averia',
  urgencia: 'alta',
  resumen: 'Respuesta simulada: la caldera no arranca y no hay calefacción.',
});

const casos = {
  bien: [200, { stop_reason: 'end_turn', content: texto(bueno) }],
  rechazo: [200, { stop_reason: 'refusal', content: [] }],
  cortado: [200, { stop_reason: 'max_tokens', content: texto(bueno.slice(0, 30)) }],
  esquema: [200, { stop_reason: 'schema_enforcement_failed', content: [] }],
  inventado: [200, { stop_reason: 'end_turn', content: texto(bueno.replace('averia', 'reclamacion')) }],
  saturado: [529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }],
};

if (!casos[caso]) {
  console.error(`Caso desconocido. Opciones: ${Object.keys(casos).join(', ')}`);
  process.exit(1);
}

createServer(async (peticion, respuesta) => {
  let cuerpo = '';
  for await (const trozo of peticion) cuerpo += trozo;
  console.log(cuerpo);
  const [estado, contenido] = casos[caso];
  respuesta.writeHead(estado, { 'content-type': 'application/json' });
  respuesta.end(JSON.stringify(
    estado === 200
      ? { type: 'message', role: 'assistant', model: 'simulado', usage: { input_tokens: 0, output_tokens: 0 }, ...contenido }
      : contenido,
  ));
}).listen(Number(puerto), () => console.log(`Claude simulado (${caso}) en el puerto ${puerto}`));
