# Activar la copia en la nube

Se hace una sola vez, mejor desde un ordenador y con **la cuenta de Google del negocio**. Los nombres de los menús pueden variar un poco.

1. Entra en <https://console.firebase.google.com> y crea un proyecto llamado `decoiluzions-agenda`. Google Analytics no hace falta. Quédate en el plan gratuito **Spark**.
2. **Authentication** → Comenzar → activa el proveedor **Google**.
3. En Authentication → Configuración → **Dominios autorizados**, añade `superdavinci-oss.github.io`.
4. **Firestore Database** → Crear base de datos → edición Standard, ubicación en Europa (la ubicación no se puede cambiar después) → **modo de producción**.
5. En Firestore → **Reglas**, pega el contenido de `firestore.rules`, cambia `CAMBIAR@gmail.com` por el correo de Google que usará la agenda y pulsa **Publicar**.
6. En Configuración del proyecto → Tus apps → icono **web** `</>`, registra una app y copia el bloque `firebaseConfig`. Ese bloque va en `js/config.js`. No es una contraseña: los datos los protegen las reglas del paso 5.

## Antes de usarla con pedidos reales

1. Crea un pedido de prueba con foto y espera a ver **Todo guardado**.
2. En Ajustes, borra los datos del móvil.
3. Entra otra vez con la misma cuenta y comprueba que el pedido y la foto vuelven.

## Si se pierde el móvil

Abre la agenda en Chrome en el móvil nuevo, pulsa **Recuperar mis datos con Google** y entra con la misma cuenta.
