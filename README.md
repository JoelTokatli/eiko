# Eiko, Drop 001: tienda 3D

Sitio estático, sin paso de build. Three.js se carga desde un CDN con versión fija.

## Verlo en local

    python3 -m http.server 8741

Abre http://localhost:8741. La página de espera está en `#espera`.

## Qué cambiar y dónde

- `js/config.js`: marca, precio, unidades, WhatsApp, lista de espera, fecha, colores y tallas.
- `js/config.js` también elige el estampado: `chest` (pecho) y `back` (espalda).
- `js/logo.js`: dibujo del logo y del símbolo. Los vectores para imprenta están en `logo/`.
- `js/textures.js`: gráficos del estampado (`backPrint`, `chestPrint`), etiqueta y bolsa.
- `js/scene.js`: luces (`LIGHTS`) y encuadres (`VIEWS`).
- `tools/build-tee.js`: patrón y simulación de tela. `cd tools && npm install && npm run build` regenera los `.glb`.

## Espejo (`#espejo`)

- `js/pose-fit.js`: cuentas de posición, giro y escala a partir de los puntos del cuerpo.
- `js/mirror.js`: cámara, detección (MediaPipe, en el dispositivo), oclusión y foto.
- `models/tee-arms.*`: la prenda simulada con los brazos a seis alturas; el espejo mezcla esas formas.
- En `localhost` aparece "Grabar prueba": guarda la cámara sin la prenda, para afinar el calce.
- La cámara solo funciona en `localhost` o con `https`. Por la IP de la red local, el teléfono no la va a permitir.
- La primera vez descarga la librería y un modelo de 31 MB en computadoras (9 MB en teléfonos), solo si el cliente abre el espejo. Si el equipo va lento, cambia solo a uno más liviano.

## Falta antes de vender

- Número de WhatsApp en `config.js` (hoy el carrito copia el pedido).
- `waitlistEndpoint` para guardar correos (hoy el formulario avisa que no está conectado).
- Control real de stock: el límite de 25 solo se aplica dentro de cada carrito.
- `gate: true` oculta la tienda hasta la fecha, pero es un bloqueo visual, no de seguridad.
- Medidas, gramaje y colores deben ajustarse a la muestra física.
