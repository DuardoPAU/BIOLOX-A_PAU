# Dudu 3D — como poñer un modelo GLB externo (opcional)

O xogo **xa trae un Dudu 3D propio** feito con Three.js: malla con volume,
esqueleto de 20 ósos e as 8 animacións (`idle`, `walk`, `run`, `talk`,
`celebrate`, `sad`, `point`, `teleport`). Non necesitas xerar nada para xogar.

Se queres substituílo por un modelo xerado cunha IA gratuíta, segue estes pasos.

## 1. Xerar o modelo (Meshy.ai ou Tripo3D, plan gratuíto)

1. Entra en https://www.meshy.ai ou https://tripo3d.ai e crea unha conta gratuíta.
2. Elixe **Text to 3D** (texto a 3D).
3. Pega este prompt:

```
Cute cartoon scientist character, stylized realism, video game hero.
Round chubby body, big rounded head, warm light skin tone (#e0ab82),
short dark brown messy hair (#231712), big friendly dark eyes,
thick dark round glasses, small smile.
White lab coat over a light blue shirt with a small cyan tie,
a tiny cyan ID badge on the chest, dark blue trousers, white sneakers.
Friendly, curious, slightly nerdy expression. Full body, A-pose,
arms slightly away from the body, no props, no background.
Clean topology, game-ready, 2k textures.
```

4. Cando remate, abre o modelo e usa **Rigging** (se o plan gratuíto o permite).
   Se non o permite, exporta sen animación: o xogo móveo igualmente co seu
   propio esqueleto interno? **Non**: un GLB sen animacións móstrase estático.
5. Exporta en **GLB** (non OBJ, non FBX).

## 2. Nomear as animacións (importante)

O xogo busca as animacións polo nome, sen distinguir maiúsculas:

| Nome do clip | Cando se usa |
|---|---|
| `idle` | parado, respirando |
| `walk` | camiñando pola illa |
| `run` | correndo |
| `talk` | falando (burbulla de diálogo) |
| `celebrate` | acerto no cuestionario |
| `sad` | fallo no cuestionario |
| `point` | sinalando unha illa |
| `teleport` | chegada cun portal ao cambiar de illa |

Se o GLB trae outros nomes (por exemplo `Armature|Idle`), renomea os clips no
editor (Blender: *Action* → nome) para que coincidan.

## 3. Colocar o ficheiro

1. Garda o ficheiro como `assets/dudu/dudu.glb` dentro do proxecto.
2. Actívao cun só atributo no `index.html`: busca `<div class="map3d-shell" id="map3d-shell"`
   e engade `data-dudu-glb="assets/dudu/dudu.glb"`. Así queda:

   ```html
   <div class="map3d-shell" id="map3d-shell" data-dudu-glb="assets/dudu/dudu.glb" hidden>
   ```

   (Se non engades ese atributo, o xogo usa o Dudu 3D propio, sen ningún erro.)
3. Publica de novo a app (deploy).

## 4. Comprobar

- Abre o xogo → **Campaña Xeral** → **Mapa 3D**.
- Debe aparecer Dudu sobre a illa seleccionada, cunha burbulla de diálogo.
- Na consola do navegador: `__XOGO3D__.dudu()` devolve `isGLB: true` se se cargou
  o teu modelo, ou `isGLB: false` se se está a usar o Dudu propio.
- Se algo falla, `__XOGO3D__.dudu().glbError` indica o motivo (por exemplo, un
  ficheiro corrupto ou unha ruta incorrecta) e o xogo mantén o Dudu propio.
