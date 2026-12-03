<p align="center">
  <img src="docs/logo.png" alt="Gmail Expenses" width="240">
</p>

# Gmail Expenses

[![Tests][tests-badge]][tests-runs]

[tests-badge]: https://github.com/victormarcias/gmail-expenses/actions/workflows/tests.yml/badge.svg?branch=develop
[tests-runs]: https://github.com/victormarcias/gmail-expenses/actions/workflows/tests.yml

[English](README.md)

📧 Google Apps Script que lee los mails de gastos de Gmail cada hora y los
escribe en una Google Sheet, una fila por transacción. Hecho para Argentina:
montos como `$ 12.345,67`, dólar cripto / blue, remitentes locales.

Solo lee el cuerpo del mail, nunca los PDF adjuntos.

📱 Los gastos en efectivo y todo lo que no llega por mail se cargan desde el
celular, con una app instalable que muestra los totales del mes (ver
[Agregar un gasto a mano](#agregar-un-gasto-a-mano)).

## Qué detecta

| Columna | Remitentes | Estado |
|---|---|---|
| 🏠 Hogar | Pagos a `BILLS` (luz, gas, agua, impuestos municipales, teléfono, internet y TV). Se leen sus facturas (y las del seguro del hogar y los vencimientos de facturas del banco) | Pagar para facturas, Pagado para pagos |
| 🖥️ Suscripciones | `SUBSCRIPTIONS`: servicios digitales (streaming, música, juegos, apps, cloud, IA). Sus recibos, en ARS o USD, sin los cargos de tarjeta de crédito | Pagado |
| 💊 Salud | `PREPAGAS` (cobertura de salud), pagadas por débito automático | Pagado |
| 💳 Tarjetas | `CREDIT_CARDS` (solo resúmenes de tarjeta de crédito, no de cuenta: una fila por saldo, ARS y USD) | Pagar |
| 🚗 Transporte | Uber, Cabify | Pagado |
| 🎁 Compras | MercadoLibre, solo compras con débito / dinero en cuenta; pagos y transferencias a cualquiera que no se conozca (ver abajo) | Pagado |
| 📦 Otros | Confirmaciones de pago de cualquier otro remitente (gateways, tiendas), nunca de uno conocido | Pagado |
| 🥑 Supermercado | PedidosYa Market, Jumbo, Disco, Vea, Coto, Carrefour, Día, ChangoMâs, La Anónima | Pagado |
| 🍔 Delivery | PedidosYa (pedidos y Plus, no Market), Rappi (pedidos y Prime), Uber Eats | Pagado |

## La planilla

Una pestaña por mes (`2026-11`). Con las categorías por defecto, las columnas
son `Fecha`, `Detalle`, `Hogar`, `Suscripciones`, `Tarjetas`, `Compras`,
`Delivery`, `Supermercado`, `Salud`, `Mascotas`, `Gustitos`, `Vacaciones`,
`Educación`, `Transporte`, `Impuestos`, `Business`, `Otros`, `USD`,
`Vencimiento` y `Estado`.

- Una fila con vencimiento va a la pestaña del mes **en que vence**, cuando
  se paga. El resto va a la pestaña del mes en que corre, no en la del mail.
- Una fila por transacción, ordenada por fecha del mail (`Fecha`), con el
  nombre del remitente en `Detalle` y el monto en su columna de categoría.
- Un mail del mismo hilo que llega dentro de `ADJUSTED_RECEIPT_HOURS` de un
  recibo anterior del mismo remitente (un recibo ajustado) no agrega fila:
  queda el primer monto.
- Una fila con el mismo remitente, vencimiento y total que otra ya escrita en
  su pestaña (una factura o resumen enviado dos veces) no se vuelve a escribir.
- `USD`: el monto original de los cargos en USD. La misma fila tiene también el
  monto en pesos en su categoría, al dólar que fija `USD_RATE` (cripto por
  defecto) de [DolarApi](https://dolarapi.com).
  La cotización usada está en la nota de la celda; si DolarApi está caída,
  se usa la última que funcionó y la nota lo aclara.
  La conversión es una referencia a la cotización del día de la corrida, no
  el monto realmente pagado: el monto real en pesos se copia a mano al
  conocerlo.
- Un mail con un monto en pesos y otro en USD (un resumen con ambos saldos, de
  algunos bancos) da dos filas: una con el saldo en pesos y otra con el saldo
  en USD y su conversión.
- `Vencimiento`: fecha de vencimiento de facturas y resúmenes.
- `Estado`: desplegable Pagar / Pagado. Los resúmenes de tarjeta y los avisos
  de vencimiento entran como Pagar; pasalos a mano a Pagado cuando los pagues.
- Pagos: las facturas de la casa y de teléfono/internet entran como Pagar.
  Muchos servicios no mandan confirmación de pago, así que marcalos Pagado a
  mano. Cada confirmación de pago o transferencia de un remitente de `PAYMENTS`
  es una fila Pagado con el nombre del destinatario, en la categoría de un
  remitente conocido con el nombre del destinatario (`Hogar` para un servicio
  público), o `Compras` si no hay ninguno. Un mail que lista facturas por vencer
  da una fila Pagar por factura, con nombre y categoría de la misma forma
  (`Hogar` si no se conoce). Las confirmaciones de cualquier remitente que no se
  conoce (un gateway de pago, una tienda) se detectan por el asunto y van a
  `Otros`, salvo que se conozca al destinatario; se nombran con el destinatario
  del asunto, o con el remitente. Si se pagó con tarjeta de crédito, no agrega
  nada: ya está en el resumen.
- Fila `TOTAL` al final: sumas de cada categoría y de `USD`. Se rearma en cada
  corrida, así que las filas agregadas a mano se incluyen.

## Mails

- Cada mail procesado queda con el label `Gmail Expenses`, marcado como leído y
  en la bandeja de entrada. Borralos una vez que estén en la planilla.
- Si no se pudo leer el monto, igual se le pone el label, sin fila: el motivo
  solo está en el log de la corrida (*Executions* en el editor de Apps
  Script). Después de arreglar los patrones, sacá el label y la próxima
  corrida lo vuelve a levantar.
- Cada corrida mira todos los mails sin label de la bandeja de entrada de un
  remitente conocido, y las confirmaciones de pago de cualquier otro remitente,
  sin importar cuán viejos sean. Los mails con label se saltean, así que nunca
  se agrega una fila dos veces. Los mails archivados nunca se miran.
- Un mail de un remitente conocido cuyo asunto no matchea no es un gasto: no
  recibe label y queda en la bandeja, y cada corrida lo vuelve a revisar.
  Archivalo o borralo para que las corridas sean rápidas.
- Una corrida deja de escanear a los 4 minutos (Apps Script la mata a los 6),
  escribe lo que tiene y le pone label solo a esos mails; el resto espera a la
  próxima corrida. La primera corrida sobre una bandeja llena puede necesitar
  algunos `run()` manuales.

## ⚠️ Doble conteo

Los resúmenes de tarjeta se suman al total. Todo lo pagado con tarjeta de
crédito que además tiene su propio mail (un viaje, una factura, la prepaga) se
cuenta dos veces: una en su columna y otra dentro del resumen. Las compras en
tiendas online, el streaming y los pagos ya saltean los cargos de tarjeta de
crédito por esta razón (`CREDIT_CARD`, cuando el mail lo dice); el resto no,
porque se asume que se pagan con débito o dinero en cuenta.

## Agregar un gasto a mano

[web/](web) es una app instalable (PWA) con tres pantallas:

- **Agregar:** elegís la categoría, escribís el precio y tocás Agregar.
  Escribe una fila `Pagado` en la pestaña del mes actual, con el campo
  Detalle como detalle (`Detalle` si no se edita). Los montos de más de
  1.000.000 se rechazan, para atajar un cero de más tipeado por error.
  El gasto se muestra como agregado al instante y se envía por atrás: hasta
  que la planilla lo tiene, queda guardado en el teléfono, contado como "por
  enviar" y se reintenta.
- **Mes:** el total del mes, lo que falta pagar, una barra por categoría y
  cada fila por día. Las flechas cambian de mes. Tocar el ícono de una fila
  abre un selector de categoría: con Confirmar, el monto pasa a esa
  columna.
- **Ajustes:** la URL y la clave de la API, la versión desplegada de la API
  y cuándo se publicó la app.

Tirar hacia abajo desde arriba de cualquier pantalla recarga la app.

<p align="center">
  <img src="docs/app-add.png" alt="Pantalla Agregar: monto, grilla de
  categorías con Supermercado elegida, campo de detalle y botón Agregar"
  width="240">
  <img src="docs/app-month.png" alt="Pantalla Mes: total del mes, monto a
  pagar, una barra por categoría y las filas del día" width="240">
</p>

La aloja GitHub Pages (`.github/workflows/pages.yml` publica `web/` en cada
cambio). El script es solo su API ([WebApp.gs](source/WebApp.gs)): una web
app que cualquiera puede alcanzar, y que solo responde a pedidos con la
clave. Para instalarla en el celular:

1. En el proyecto de Apps Script, agregá la Script Property `API_KEY` con un
   valor largo y aleatorio (`openssl rand -hex 24`).
2. Corré `./deploy.sh`. Sube el código, crea la web app y copia su URL
   (termina en `/exec`).
3. Abrí la URL de Pages en Safari y después *Compartir → Agregar a pantalla
   de inicio*.
4. Abrí la app desde la pantalla de inicio y pegá la URL y la clave en
   Ajustes. Quedan guardadas solo en el celular.

Cada `./deploy.sh` publica una versión nueva de la API, y la URL no cambia.

## Arquitectura

<p align="center">
  <img src="docs/architecture.svg" alt="Arquitectura: Gmail y un schedule
  alimentan el mail scanner, el parser y el sheet writer en Apps Script, que
  escriben en Google Sheets; la app de gastos agrega filas por la web API">
</p>

## Instalación

Necesita [Node.js](https://nodejs.org). Desde el repo, corré:

```bash
./scripts/setup.sh
```

Instala [clasp](https://github.com/google/clasp) (la CLI de Google para Apps
Script), crea el proyecto de Apps Script y sube el código, y después abre cada
página donde hay que hacer algo a mano:

1. Activar la Apps Script API.
2. Crear la planilla y pegar su URL.
3. Agregar `FILE_ID` en *Project Settings → Script Properties* (el script
   copia el valor).

   <img src="docs/script-properties.png" alt="Script Properties con una
   propiedad FILE_ID" width="480">

4. Correr `install()` desde el editor y aceptar los permisos. Crea el trigger
   que llama a `run()` cada `RUN_EVERY_HOURS`.

   <img src="docs/run-function.png" alt="Menú de funciones del editor de
   Apps Script: install, run, dryRun y las demás funciones" width="480">

   <img src="docs/trigger.png" alt="Trigger de Apps Script: run,
   Time-driven, Hour timer, Every hour" width="480">

Se puede correr de nuevo en cualquier momento: saltea lo que ya está hecho.
Los pasos del browser que terminó quedan en `.setup-done` (ignorado por git);
borrarlo los repite.

Después, cada cambio sube con `./deploy.sh` (inicia sesión de su propio
usuario de `clasp` como `CLASP_ACCOUNT` de `.env` si hace falta, corre
`clasp push` y actualiza la web app). Antes copiá `.env.example` a `.env`. Para
procesar de inmediato, corré `run()` desde el editor.

> ⚠️ Editá en local, no en el editor web: `clasp push` pisa lo que se haya
> cambiado ahí.

## Configuración

Cada ajuste está explicado en un comentario al lado, en el archivo donde vive:

- [Config.gs](source/Config.gs): intervalo de corrida, opciones de `dryRun()`,
  la cotización del dólar y el label.
- [Categories.gs](source/Categories.gs): remitentes, categorías y sus patrones.
  Para agregar una categoría, agregá una clave a `CATEGORIES`.

Solo los IDs van en Script Properties.

### Probar cambios

`./tests/run-tests.sh` chequea la sintaxis de cada script y corre los
tests del parser y de las categorías, con mails inventados. Antes, corré
`npm install` una vez: también instala un hook de pre-commit que los corre,
igual que GitHub Actions en cada push a `develop` y cada pull request.
`npm run test:mutation` corre mutation testing, que también se corre en cada
pull request.

Después de un cambio, corré `./deploy.sh --open` y después `dryRun()` desde
el editor: loguea lo que haría `run()` con los mails sin label de la bandeja
de entrada, más los que tienen label de las últimas `DRY_RUN_HOURS`, sin
poner labels ni tocar la planilla.

```
OK       [Salud] 12/11/2026 Prepaga – Tu factura está disponible
         $ 185000 | vence 22/11/2026 | Pagado
REVIEW   [Compras] 05/11/2026 Wallet – Pago aprobado en Empresa
         no amount found
         body: "Hola,\nLe pagaste a Empresa…"
SKIP     [Compras] 08/11/2026 Tienda – Compraste Auriculares
         skipIf matched
IGNORED  Delivery – 50% OFF en tu próximo pedido
         subject didn't match
```

Escribí los patrones propios contra el `body` que loguea para los mails
`REVIEW`: es el texto plano limpio contra el que corren los patrones, que a
menudo difiere de cómo se ve el mail.
