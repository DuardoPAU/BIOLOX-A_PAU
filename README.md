# 🧬 XOGO PAU · Arquipélago de Mundos Biolóxicos

Videojuego educativo de **Bioloxía para a PAU de Galicia**: 6 arquipélagos, 66 illas, 162 preguntas escritas + 6 generadores dinámicos, 3 vidas por misión, estrelas, reliquias, rangos de XP, mapa 2D clásico, mapa 3D del archipiélago y **mundos interiores 3D explorables** con Dudu como personaje en tercera persona.

Todo el juego es **estático y offline**: no hay dependencias de pago, ni servicios externos, ni cuentas, ni base de datos. El progreso se guarda en el navegador.

---

## 1. Cómo ejecutarlo

Requisitos: **Node.js 20 o superior** (probado con Node 26).

```bash
node server.js
# abre http://localhost:3000
```

También sirve cualquier servidor estático que entregue los ficheros de la raíz:

```bash
python3 -m http.server 3000
```

> Ábrelo siempre por `http://`, no con doble clic sobre `index.html`: los módulos ES y el audio necesitan un origen HTTP.

Para publicarlo con Docker:

```bash
docker build -t xogo-pau .
docker run -p 3000:3000 xogo-pau
```

---

## 2. Ficheros del proyecto

| Fichero | Qué contiene |
|---|---|
| `index.html` | **Todo el juego original**: portada, mapa 2D de los 6 arquipélagos, islas, panel de isla, cuestionario, vidas, XP, estrelas, reliquias, rangos, Dudu 2D (`getDuduSVG`). |
| `mundo3d.js` | Mapa 3D del archipiélago (Three.js): 11 islas flotantes, agua, cascadas, vegetación instanciada, cámara libre ratón/táctil, selección de isla, Dudu 3D y selector 2D/3D. |
| `mundos3d.js` | **Mundos interiores 3D explorables** (uno por isla): terreno procedural, decoración temática, Dudu en tercera persona, controis WASD/joystick, portal de misión y objetivos. |
| `dudu3d.js` | Dudu 3D procedural: 20 ósos, 8 animaciones (`idle`, `walk`, `run`, `talk`, `celebrate`, `sad`, `point`, `teleport`). Carga opcional de un GLB externo. |
| `audio3d.js` | Audio 100 % procedural con WebAudio (ambiente, pasos, recogida, portal, acierto/error) y botón de silencio persistente. |
| `mundo3d.css` | Estilos del mapa 3D, de los mundos interiores, del HUD y de los controles. |
| `server.js` | Servidor estático sin dependencias + endpoint de descarga del juego en ZIP. |
| `vendor/three.module.js`, `vendor/three.core.js` | Three.js incluido en el repositorio (licencia MIT): funciona sin CDN. |
| `assets/dudu/LEEME-GLB.md` | Instrucciones para sustituir Dudu por un GLB generado con IA. |
| `respaldo/index-2d-original.html` | Copia de seguridad del juego 2D original. |
| `tests/*.mjs` | Pruebas automatizadas en Chromium real con WebGL. |
| `Dockerfile` | Imagen Alpine non-root para despliegue. |

---

## 3. Las fases del proyecto

1. **Fase 1 — Archipiélago 3D.** 11 islas flotantes con volumen real, montañas, cascadas, agua con shader, cielo y nubes, vegetación instanciada, cámara orbital con ratón/táctil, selección de isla y selector 2D/3D. Respeta nombres, iconos, orden, coordenadas y desbloqueos del mapa 2D.
2. **Fase 2 — Dudu 3D animado.** Dudu modelado por código (no un sprite): cuerpo redondeado, bata blanca, gafas, pelo oscuro, brazos y piernas articulados, 8 animaciones independientes y burbujas de diálogo con sus textos originales.
3. **Fase 3 — Mundos interiores.** 11 escenarios explorables en tercera persona, con terreno procedural, decoración temática por isla, cámara de seguimiento y portal que arranca la misión existente.
4. **Fase 4 — Objetivos jugables.** Tres **muestras biolóxicas** por mundo: al recogerlas Dudu reacciona, el HUD cuenta `🔬 0/3` y al completarlas el **portal se potencia** (luz blanca y aviso). Entrar en el portal sigue lanzando el cuestionario de siempre.
5. **Fase 5 — Audio.** Sonido sintetizado en tiempo real: ambiente según el tema del mundo, pasos, recogida, portal, acierto y error. Botón 🔊/🔇 (tecla **M**) y preferencia guardada.
6. **Fase 6 — Rendimiento y entrega.** Botón **Calidad: Alta/Rápida** (persistente), detección de WebGL con vuelta automática al mapa 2D, y descarga del juego completo en `.zip` desde la portada.

---

## 4. Controis

**Mapa del archipiélago (3D)**
- Arrastrar con el ratón / un dedo: girar.
- Rueda / pellizcar: zoom.
- Clic o toque en una isla: seleccionar; «Entrar» abre la misión.
- Botón de vista inicial y botón 2D/3D.

**Mundos interiores**
- `W A S D` o flechas: andar · `Shift` o botón «Correr»: correr.
- Arrastrar: girar la cámara · rueda o pellizco: zoom.
- Móvil: joystick táctil + arrastre + pellizco.
- Acércate a las muestras para recogerlas y al portal para entrar en la misión.

**Global**
- `M`: activar/desactivar sonido.

---

## 5. Qué se conserva del juego original (sin tocar)

- Las **162 preguntas escritas + 6 generadores dinámicos**, con sus textos y respuestas.
- **15 preguntas por isla, 3 vidas, estrelas, reliquias (66), rangos de XP y desbloqueos por bloque**.
- El **mapa 2D**, el panel de isla, el cuestionario y la portada.
- El **Dudu 2D** (`getDuduSVG`) con sus chistes y burbujas.
- El guardado en `localStorage` con la misma clave `xogopau_v7_block_worlds`: las partidas existentes siguen funcionando.

Las fases 1–4 **solo leen y escriben** a través de la API `window.XOGO` del juego original; no duplican puntuaciones ni desbloqueos.

---

## 6. Descargar el juego completo

En la portada hay un botón **«⬇️ Descargar o xogo completo (.zip)»** que genera al vuelo un ZIP con todos los ficheros (código, `vendor/`, `assets/`, `tests/`, `respaldo/`, este README y el `Dockerfile`).

También por HTTP:

```bash
curl -O http://localhost:3000/descargar/xogo-pau.zip
unzip xogo-pau.zip -d xogo-pau && cd xogo-pau && node server.js
```

El ZIP se genera con el método *store* (sin compresión) usando solo módulos nativos de Node: no requiere ninguna librería.

---

## 7. Pruebas

```bash
node tests/mundo3d.check.mjs    # Fases 1-2: archipiélago, cámara, Dudu 3D
node tests/mundos3d.check.mjs   # Fase 3: mundos interiores, portal, misión
node tests/fases456.check.mjs   # Fases 4-6: muestras, audio, calidad, ZIP
```

Las pruebas levantan el servidor, abren Chromium con WebGL por software y comprueban geometría, animaciones, controles, estado del juego y que el cuestionario y el mapa 2D siguen intactos.

---

## 8. Dudu con un modelo GLB propio (opcional)

El juego trae un Dudu 3D generado por código que funciona siempre. Si quieres uno modelado en IA, sigue `assets/dudu/LEEME-GLB.md`: deja el fichero en `assets/dudu/dudu.glb` (o define `window.XOGO_DUDU_GLB`) y el juego lo usará automáticamente, manteniendo el Dudu procedural como alternativa.

---

## 9. Créditos y licencias

- **Three.js** — licencia MIT, incluido en `vendor/`.
- Gráficos, terreno, vegetación, personaje y audio: **100 % procedurales**, generados por código. Sin modelos de pago, sin CDN y sin servicios con cuenta.
- Contenidos de Bioloxía y diseño del juego: proyecto **XOGO PAU**.
