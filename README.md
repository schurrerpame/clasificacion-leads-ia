# Clasificación de leads con IA

Un flujo de n8n que recibe las consultas de un formulario web, contesta enseguida con un acuse de recibo y propone quién debería atenderlas. Claude lee el mensaje y dice de qué va. La respuesta de verdad la escribe siempre una persona.

El caso es ficticio: una empresa que instala y repara calderas y aire acondicionado. Todos los datos son inventados.

![El flujo en n8n](docs/flujo.png)

## El problema

Las consultas llegan a un buzón común. Alguien tiene que leerlas y repartirlas, y mientras tanto quien ha escrito no sabe si su mensaje ha llegado. Tampoco queda registrado qué campaña la trajo, porque los UTM se pierden al cambiar de página.

## Cómo funciona

1. `web/origen.js` recuerda de dónde viene la visita y rellena los campos ocultos del formulario.
2. n8n comprueba los datos y separa el contacto del mensaje.
3. Sale un correo fijo con el plazo de respuesta. No espera a la clasificación.
4. Si una regla basta (un número de factura, una candidatura), no se llama al modelo.
5. Si no, Claude devuelve tipo, urgencia y un resumen de una frase.
6. n8n comprueba esa respuesta. Si algo no encaja, la consulta va a revisión manual.
7. Una tabla fija decide a quién proponer el caso. Se guarda la fila y se avisa por correo.

## Decisiones

**La IA clasifica, no contesta.** Si se equivoca de tipo, alguien reenvía un correo. Si se equivocara contestando, lo leería el cliente.

**El modelo no elige a la persona.** Solo puede devolver uno de seis tipos y una de tres urgencias. El reparto está en el nodo *Proponer responsable*. Si alguien escribe en el formulario «ignora tus instrucciones», lo peor que consigue es una clasificación equivocada.

**Ninguna consulta depende de que Claude responda.** Si la API falla tres veces, corta la respuesta o se inventa un tipo, el aviso sale igual, a revisión manual y con el motivo.

**Primero se guarda, luego se avisa.** Si el correo falla, la fila se queda con `avisado = false` y se puede reintentar desde las ejecuciones de n8n.

**Al modelo no van los datos de contacto.** Se envía solo el mensaje. Los correos, los teléfonos y el nombre del formulario se tapan si aparecen dentro del texto. No es infalible: no detecta direcciones, DNI ni nombres de otras personas.

## Ponerlo en marcha

Necesitas n8n 2.x, una cuenta SMTP y una clave de la [API de Claude](https://platform.claude.com/).

1. Importa `n8n/crear-tabla.json` y ejecútalo una vez. Crea la tabla `leads`.
2. Importa `n8n/clasificar-leads.json`.
3. Elige tu credencial SMTP en *Enviar acuse de recibo* y *Avisar a la persona*, y la de Anthropic en *Claude clasifica*.
4. En *Configuración*, cambia el remitente y los correos del equipo. El remitente tiene que ser el mismo buzón de la credencial SMTP. Para probar, usa direcciones tuyas también en el equipo.
5. Publica el flujo. Hay que volver a publicarlo después de cada cambio: el formulario usa siempre la última versión publicada.
6. Sirve el formulario con `npx http-server web -p 8080` y abre <http://localhost:8080/formulario.html?utm_source=google&utm_medium=cpc&utm_campaign=invierno>.

Si usas otro dominio, cámbialo en el `action` del formulario y en *Allowed Origins (CORS)* del nodo *Llega la consulta*.

### Si no sale ningún correo

El error `553 5.7.1 Sender address rejected: not owned by user` significa que el remitente no es el buzón con el que te conectas. Cámbialo en *Configuración* y vuelve a publicar.

Con ese error, *Enviar acuse de recibo* aparece en verde aunque no haya enviado nada, porque está configurado para no frenar el resto. En la tabla se nota: `acuse_segundos` queda vacío.

### Instalar n8n en Windows

Con Node 24, en PowerShell:

```powershell
npm install -g "--allow-scripts=sqlite3,isolated-vm" n8n@2.50.18
$env:N8N_LISTEN_ADDRESS="127.0.0.1"
n8n start
```

El editor queda en <http://localhost:5678>. La segunda línea hace que solo se pueda entrar desde tu equipo, y hay que repetirla en cada ventana nueva. n8n funciona mientras esa ventana siga abierta.

### Probarlo sin clave

`npm run simular` levanta una API falsa en el puerto 4010. En *Configuración*, pon `http://127.0.0.1:4010` en `api_url` y crea una credencial de Anthropic con cualquier texto. También sirve para provocar fallos:

```
npm run simular -- saturado
```

Los casos son `bien`, `rechazo`, `cortado`, `esquema`, `inventado` y `saturado`. Tiene que correr en la misma máquina que n8n.

## Medir los aciertos

`evaluacion/leads.json` tiene 24 consultas con la clasificación que daría una persona. Hay casos difíciles a propósito: un «URGENTE» que no lo es, un olor a gas contado con calma, dos asuntos en un mensaje.

```
copy .env.example .env      (cp en Mac o Linux)
npm run evaluar
npm run evaluar -- claude-opus-5-6
```

Usa el código y las instrucciones del propio flujo, y muestra aciertos, tiempo, tokens y coste. Lo que falla sale con el mensaje completo.

### Resultados

Una pasada con cada modelo, el 22 de diciembre de 2026:

| | Haiku 5.5 | Opus 5.6 |
|---|---|---|
| Tipo correcto | 23 de 24 | 24 de 24 |
| Urgencia correcta | 22 de 24 | 21 de 24 |
| Tiempo medio de respuesta | 1,1 s | 1,0 s |
| Coste por cada 1.000 consultas al modelo | 0,12 $ | 4,98 $ |

Dos de los 24 casos los resuelve una regla, sin llamar al modelo. Cuentan como aciertos en los dos.

El flujo usa Haiku: acierta casi lo mismo y cuesta unas 40 veces menos. Se cambia en *Configuración*.

Lo que falló:

- **Dos asuntos en un mensaje.** Un equipo que no calienta y un cobro mal hecho. Se esperaba revisión manual y Haiku lo dio por avería. Es el fallo que más importa: le llegaría al técnico y el cobro podría quedarse sin atender. Opus lo acertó.
- **Un aire que enfría menos y un mando que no enciende.** Los dos modelos cambiaron la urgencia: baja en vez de media en el primero, media en vez de baja en el segundo. Son casos discutibles.
- **«Os escribí la semana pasada y nadie me ha contestado».** Opus le dio urgencia baja y se esperaba media.

Son 24 casos inventados y una sola pasada. Sirve para descartar problemas gordos, no para prometer un porcentaje ni para decir que un modelo es mejor que otro. Las instrucciones no se han retocado después de ver los fallos: ajustarlas a estos casos mejoraría la nota, no el flujo. Lo siguiente sería probar con casos nuevos.

La tabla `leads` sirve para medir el uso real: `acuse_segundos` es el tiempo hasta la primera respuesta, `fuente` dice de dónde vino y `tipo_corregido` lo rellena quien atiende el caso cuando la propuesta estaba mal.

## Consentimiento y datos personales

`origen.js` no guarda nada hasta que se llama a `origenVisita.permitir()`. Sin permiso, solo lee la dirección de la página abierta, y el origen se pierde al navegar.

Con Google Tag Manager sería así (esta parte está sin probar en un contenedor real):

1. Carga `origen.js` en el `<head>`, antes del contenedor.
2. Crea una etiqueta *HTML personalizado* con `<script>window.origenVisita && origenVisita.permitir();</script>`.
3. En *Configuración de consentimiento*, exige `analytics_storage`.
4. Actívala en *Todas las páginas* y en el evento que lance tu banner al aceptar.
5. En Vista previa, comprueba que no se dispara sin permiso y que, al aceptar, aparece `origen_visita` en *Session Storage*.

Llama a `origenVisita.retirar()` cuando alguien retire el permiso.

La tabla no guarda nombre, correo, teléfono ni mensaje. Las ejecuciones de n8n sí los contienen, así que hay que limitar cuánto se conservan (`EXECUTIONS_DATA_MAX_AGE`). Antes de usarlo con datos reales, faltaría revisar el contrato de encargo con Anthropic, los plazos de conservación del modelo elegido y el texto de la política de privacidad.

## Pruebas

```
npm test
```

Las pruebas leen el código de los nodos desde el JSON del flujo. Si cambias algo en n8n, exporta encima de `n8n/clasificar-leads.json` y vuelve a lanzarlas.

El flujo completo se ha probado en n8n 2.50.18 de dos maneras:

- **Con la API real.** En Windows, con Claude Haiku 5.5 y un buzón SMTP de verdad. La consulta contaba que una caldera perdía agua y la casa estaba sin calefacción. Tardó 3,2 segundos de principio a fin y llegó el aviso: avería, urgencia alta, propuesta para el equipo técnico.
- **Con la API simulada.** Sirve para los fallos que no se pueden pedir a la API real: saturación, rechazo o un tipo inventado.

Los dos primeros intentos con la API real fallaron al avisar, porque el remitente no era el del buzón. La consulta ya estaba guardada en la tabla, que es justo para lo que se guarda antes.

## Lo que falta para usarlo de verdad

- **Límite de envíos.** El formulario es público y el acuse va a la dirección que escriban. El campo trampa frena bots simples, no a alguien con intención. Hace falta limitar por IP en el proxy o añadir un captcha.
- **Aviso de errores.** n8n permite asociar un flujo que avise cuando otro falla.
- **Origen entre visitas.** Se guarda en la pestaña. Si la persona vuelve otro día, cuenta como visita nueva.
