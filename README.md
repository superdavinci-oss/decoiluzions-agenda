# Agenda Decoiluzions

Agenda de pedidos de repostería y decoración para el móvil. Es una web instalable: funciona sin internet, sin suscripciones y sin IA.

**Los pedidos no están en este repositorio.** Se guardan en el móvil y, cuando se active, en la base de datos privada de Firebase del negocio.

- Activar la copia en la nube: [GUIA-FIREBASE.md](GUIA-FIREBASE.md)
- Pruebas de la lógica: `npm test`
- Al publicar cambios, sube `VERSION` en `sw.js` para que el móvil reciba la versión nueva.

| Archivo | Qué hace |
|---|---|
| `js/app.js` | Pantallas |
| `js/model.js` | Fechas, dinero, mensajes, calendario |
| `js/quote.js` | Imagen del presupuesto |
| `js/gift.js` | Regalo de bienvenida |
| `js/db.js` | Datos en el móvil y copia en archivo |
| `js/sync.js` | Copia en la nube |
| `firestore.rules` | Quién puede leer los datos |
| `tests/pantallas.cjs` | Pruebas de pantallas; necesita Playwright y los emuladores de Firebase (Auth 9099, Firestore 8080) |

`vendor/firebase.js` es el SDK de Firebase empaquetado con esbuild a partir de `tests/firebase-entrada.js`.
