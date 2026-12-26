# Changelog

Todos los cambios notables de Gmail Expenses se documentan en este archivo.

El formato se basa en
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).
Las versiones son `<años desde 2026>.<mes>.<parche>`: 0.11.0 es noviembre de
2026 y 1.1.0 es enero de 2027. Un release extra dentro del mes sube el parche.

[English](CHANGELOG.md)

## [Unreleased]

### Seguridad

- **Carga manual:** el HTML que se escribe en la página pasa por
  DOMPurify.

### Agregado

- **Aerolíneas:** las confirmaciones de compra van a Vacaciones, y el pago
  de la misma compra desde una billetera no suma otra fila.
- **Pagos:** las confirmaciones de un servicio de pago de facturas.
- **Carga manual:** Mes muestra su total en USD, al dólar del día 1 del mes,
  con esa cotización al lado.
- **Demo:** la app de carga manual con datos inventados, en GitHub
  Pages.
- **Carga manual:** tocar la barra de una categoría filtra Mes.
- **Carga manual:** las etiquetas bajo un precio en Mes entran y salen
  deslizándose.
- **Carga manual:** el total de Mes cuenta desde el último visto hasta el
  nuevo.
- **Carga manual:** un sobre antes de la categoría de una fila de Mes marca
  un gasto cargado desde un email, y su editor lo dice.
- **Carga manual:** deslizar una fila de Mes a la izquierda la borra, con
  opción de deshacer, y deslizar el editor hacia abajo lo cierra. El editor
  baja al cerrarse.
- **Carga manual:** tocar cualquier parte de una fila abre su editor. Agregar
  deselecciona la categoría después de cargar. Agregar y el editor muestran la
  categoría elegida en su color. La barra de pestañas solo se oculta con el
  teclado abierto, el monto se ve mejor, el inicio de sesión es el botón
  blanco de Google y Ajustes dice `Último build`.
- **Carga manual:** un cambio en una fila de Mes no repite las animaciones de
  las barras ni de las filas.
- **Categorías:** `Business`, una categoría de carga manual con su
  propia columna.
- **Carga manual:** la pantalla Agregar entra en cualquier teléfono: los
  botones de categoría toman la altura que deja la pantalla, y la pantalla
  scrollea un poco.
- **Carga manual:** unos cuadrados de carga ocupan el lugar de las
  categorías hasta la primera conexión, y la grilla se anima una sola vez en
  cada apertura.
- **Tests:** `./tests/run-tests.sh` chequea la sintaxis de cada script y corre
  los tests del parser y de las categorías. Un hook de pre-commit y un
  workflow de GitHub Actions los corren con un linter de tests, y mutation
  testing chequea cada push que cambia código o tests y cada pull request.
- **Capturas:** un commit que toca `web/` vuelve a sacar las capturas de la
  app.
- **README:** una sección Arquitectura con un diagrama de los módulos.
- **Carga manual:** un gasto se muestra como agregado al instante y se envía
  por atrás, guardado en el teléfono y reintentado hasta que la planilla lo
  tiene.
- **Carga manual:** la categoría elegida se ve debajo del título de la
  pantalla Agregar.
- **Carga manual:** el precio va debajo de los botones de categoría, y la
  barra de pestañas queda más abajo en teléfonos con indicador de inicio.
- **Carga manual:** Ajustes muestra cuándo se publicó la app.
- **Carga manual:** el mes actual se pide al abrir la app, antes de tocar
  Mes.

### Cambiado

- **Carga manual:** un script por pantalla.
- **Script:** los archivos de `source/` son `.js`.
- **Datos:** los gastos viven en Firestore. La planilla es un export que cada
  corrida reescribe en los meses que cambiaron.
- **Carga manual:** la app lee y escribe en Firestore, con login de Google, y
  la sirve Firebase Hosting. Mes se ve al instante y se actualiza en vivo, y
  se puede editar monto, detalle y estado de una fila, o borrarla. Se quita
  la API de Apps Script.
- **Categorías:** `Ocio` ahora es `Gustitos`, así que hay que renombrar su
  encabezado en las pestañas mensuales existentes. Mascotas y Otros tienen
  colores nuevos en el botón, y Mascotas un emoji nuevo.
- **Categorías:** el emoji y el color de cada una se definen junto a ella en
  `Categories.gs`, cuyo orden es el de los botones de la app y el de las
  columnas de las pestañas mensuales nuevas.
- **Carga manual:** la página ahora es una app instalable en GitHub Pages,
  con ícono propio y sin el cartel de Google, y tres pantallas: Agregar, Mes
  (el total del mes, una barra por categoría y cada fila, con su categoría
  editable) y Ajustes. Mes abre con la copia guardada en el teléfono y se
  actualiza cuando llegan los datos nuevos, con una línea que muestra que
  carga. El script sirve solo su API, protegida por la Script Property
  `API_KEY`.
- **Planilla:** una fila con vencimiento va a la pestaña del mes en que
  vence, no a la del mes en que corre.

- **Deploy:** `deploy.sh` también imprime la URL del proyecto de Apps
  Script, junto a la de la web app.

### Corregido

- **Planilla:** una factura o resumen repetido en el mes (misma moneda y
  total) se escribe una sola vez.
- **Pagos:** las facturas salen solo del mail de quien las emite, no del aviso
  de facturas por vencer de un banco.
- **Tarjetas:** un aviso para pagar la tarjeta se lee como resumen, los
  vencimientos pueden nombrar el mes y el resumen de la tarjeta de una
  billetera es una fila Pagar. La confirmación de pago de una tarjeta no
  agrega fila.
- **Pagos:** una confirmación de pago con el mismo monto que una
  factura la marca Pagado en lugar de agregar una fila.
- **Recibos ajustados:** la ventana después del primer recibo es de 15
  minutos, y se cambia en Ajustes.
- **Links:** `scripts/links.sh` muestra todos los links del proyecto, igual que
  `deploy.sh`.
- **Archivado:** en Ajustes se puede archivar los mails procesados.
- **Montos:** los pesos y los USD se guardan y se muestran sin centavos.

### Corregido

- **Gmail:** con el archivado activado, un email con una factura por
  pagar queda en la bandeja de entrada.

## [0.11.0] - 2026-11-26

### Agregado

- **Carga manual:** una página web de una pantalla (categoría, detalle,
  precio, Agregar) que escribe una fila pagada en la pestaña del mes actual.
  La sirve el script como web app que solo su dueño puede abrir, con el logo
  del proyecto en la página y un favicon cuadrado en su pestaña.
  `deploy.sh` la instala e imprime su URL.
- **Categorías:** `Ocio`, `Mascotas`, `Impuestos`, `Educación` y
  `Vacaciones`, para cargas manuales. La web app las muestra como una
  grilla de botones de colores con emoji; la elegida queda
  presionada y su nombre se ve abajo. Al inicio no hay ninguna elegida.
- **Proyecto:** logo al inicio del README y un `README.es.md` en
  español.

### Cambiado

- **Gmail:** los mails procesados se marcan como leídos junto con el label.
- **Pagos:** se saltean las confirmaciones del sitio de pago de facturas de
  los bancos: la factura ya es una fila.
- **Deploy:** clasp usa su propio usuario con nombre, así que iniciar sesión
  en la cuenta de otro proyecto ya no cierra la de este.
- **Facturas:** las facturas de agua en cuotas dan una fila Pagar por cuota.
- **Categorías:** `Servicios` ya no existe. Las facturas de teléfono,
  internet y TV van a `Hogar`, y los servicios digitales a `Suscripciones`.
- **Proyecto:** el código de Apps Script vive en `source/`, que es lo que
  sube `clasp push`.
- **Setup:** `setup.sh` recuerda los pasos del browser que terminó y los
  saltea al correrlo de nuevo.
- **Carga manual:** agregar un gasto es más rápido: una sola llamada al
  servidor por Agregar, la fila va justo arriba del TOTAL sin ordenar, y las
  categorías vienen con la página.

### Corregido

- **Recibos ajustados:** solo un recibo anterior del mismo remitente hace que
  un mail sea un recibo ajustado. Una respuesta u otro mail del hilo ya no
  descarta un recibo real.
- **TOTAL:** se borra la fila TOTAL que queda entre los datos cuando se
  agregan filas a mano debajo, así los totales no se cuentan dos veces.

[Unreleased]: https://github.com/victormarcias/gmail-expenses/compare/0.11.0...HEAD
[0.11.0]: https://github.com/victormarcias/gmail-expenses/releases/tag/0.11.0
