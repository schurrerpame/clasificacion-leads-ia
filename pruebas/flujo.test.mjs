import test from 'node:test';
import assert from 'node:assert/strict';
import { ejecutar, hastaReglas, config } from './nodo.mjs';

const base = { email: 'ana@example.com', mensaje: 'La caldera no arranca desde ayer.' };
const revisar = (cuerpo) =>
  ejecutar('Revisar y separar datos', { body: cuerpo }, { Configuración: { config } });
const enviado = (cuerpo) => {
  const { peticion } = ejecutar('Preparar petición', hastaReglas({ ...base, ...cuerpo }));
  return peticion.messages[0].content;
};
const comprobar = (respuesta) =>
  ejecutar('Comprobar respuesta', respuesta, { 'Anotar acuse': hastaReglas(base) }).clasificacion;
const respuesta = (valor) => ({
  stop_reason: 'end_turn', model: 'prueba', content: [{ type: 'text', text: JSON.stringify(valor) }],
});

test('pide correo y mensaje', () => {
  assert.deepEqual(revisar({}).errores, ['email', 'mensaje']);
  assert.deepEqual(revisar({ email: 'ana@', mensaje: 'hola' }).errores, ['email']);
  assert.equal(revisar(base).valido, true);
});

test('no admite dos destinatarios en el correo', () => {
  assert.equal(revisar({ ...base, email: 'a@example.com,b@example.com' }).valido, false);
});

test('conserva el origen y dice cuándo no lo sabe', () => {
  assert.equal(revisar({ ...base, utm_source: 'google', utm_medium: 'cpc' }).origen.medio, 'cpc');
  assert.equal(revisar(base).origen.fuente, 'desconocido');
});

test('detecta el campo trampa', () => {
  assert.equal(revisar({ ...base, web: 'http://spam.example' }).es_spam, true);
  assert.equal(revisar({ ...base, web: '' }).es_spam, false);
});

test('una regla clara evita la llamada al modelo', () => {
  const c = hastaReglas({ ...base, mensaje: 'No me cuadra la factura FAC-2026-0143.' }).clasificacion;
  assert.equal(c.via, 'regla');
  assert.equal(c.tipo, 'facturacion');
});

test('dos reglas a la vez: decide el modelo', () => {
  const mensaje = 'Adjunto mi currículum y pregunto por la factura FAC-2026-0143.';
  assert.equal(hastaReglas({ ...base, mensaje }).clasificacion, null);
});

test('un mensaje muy corto va a revisión manual', () => {
  assert.equal(hastaReglas({ ...base, mensaje: 'Llamadme' }).clasificacion.via, 'manual');
});

test('los datos de contacto no llegan a Claude', () => {
  const texto = enviado({
    nombre: 'José Ruiz', telefono: '600 111 222',
    mensaje: 'Soy José Ruiz. Llamadme al 600 111 222 o al +34 600-111-222, o escribid a jose.ruiz@example.com.',
  });
  assert.doesNotMatch(texto, /José|Ruiz|600|111|example\.com/i);
  assert.match(texto, /\[teléfono\].*\[teléfono\].*\[correo\]/);
});

test('las fechas, los importes y las palabras parecidas al nombre se conservan', () => {
  const texto = enviado({ nombre: 'Sol', mensaje: 'Quiero paneles solares el 15/01/2027, máximo 12.500 euros.' });
  assert.match(texto, /solares el 15\/01\/2027, máximo 12\.500 euros/);
});

test('acepta una respuesta correcta', () => {
  const c = comprobar(respuesta({ tipo: 'averia', urgencia: 'alta', resumen: 'Sin calefacción.' }));
  assert.equal(c.via, 'modelo');
  assert.equal(c.tipo, 'averia');
});

for (const [nombre, valor] of Object.entries({
  'la API falla': { error: { message: '529' } },
  'el modelo rechaza la petición': { stop_reason: 'refusal', content: [] },
  'la respuesta llega cortada': { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"tipo"' }] },
  'no cumple el esquema': { stop_reason: 'schema_enforcement_failed', content: [] },
  'no hay texto': { stop_reason: 'end_turn', content: [] },
  'el JSON es null': respuesta(null),
  'se inventa un tipo': respuesta({ tipo: 'reclamacion', urgencia: 'alta', resumen: 'x' }),
  'se inventa una urgencia': respuesta({ tipo: 'averia', urgencia: 'crítica', resumen: 'x' }),
  'falta el resumen': respuesta({ tipo: 'averia', urgencia: 'alta', resumen: ' ' }),
  'no encaja en ningún tipo': respuesta({ tipo: 'otro', urgencia: 'baja', resumen: 'x' }),
})) {
  test(`revisión manual si ${nombre}`, () => assert.equal(comprobar(valor).via, 'manual'));
}

test('la tabla propone a la persona y la duda va a revisión', () => {
  const proponer = (via, tipo) => ejecutar('Proponer responsable', {
    ...hastaReglas(base), acuse: { enviado: true, segundos: 1 },
    clasificacion: { via, tipo, urgencia: 'alta', resumen: 'x', motivo: 'x' },
  });
  assert.equal(proponer('modelo', 'averia').aviso.para, config.equipo.tecnico);
  assert.equal(proponer('modelo', 'presupuesto').aviso.para, config.equipo.comercial);
  assert.equal(proponer('manual', 'averia').aviso.para, config.equipo.revision);
});
