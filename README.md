# FORMA · Rutina de gym (PWA)

App móvil para tu rutina de 5 días (nivel intermedio, Smart Fit, déficit calórico):

- Rutina por días (L–D) con series × repeticiones y descanso de cada ejercicio.
- Registro por serie: peso (kg), repeticiones y check. Muestra tu última sesión y sugiere subir de peso (doble progresión).
- Visor 3D por ejercicio: figura anatómica transparente con el músculo principal en rojo y los secundarios en cian, cada uno con su nombre y una línea guía, y una trayectoria punteada que muestra el recorrido del movimiento. Arrastra para rotar, pellizca para acercar, o usa 3/4 · Frente · Lado · Espalda.
- Progreso con gráfica de peso por ejercicio, exportar/importar respaldo (JSON).
- Funciona sin internet (service worker) y se puede instalar en la pantalla de inicio.

Todo se guarda en el teléfono (localStorage). No hay servidor ni cuentas.

## Publicar en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `forma-gym`).
2. Sube **el contenido de esta carpeta** a la raíz del repo (que `index.html` quede en la raíz).
3. En el repo: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, rama `main`, carpeta `/ (root)` → Save.
4. En ~1 minuto estará en `https://TU_USUARIO.github.io/forma-gym/`.
5. Ábrela en el celular y usa «Añadir a pantalla de inicio».

Con git:

```bash
git init && git add . && git commit -m "FORMA"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/forma-gym.git
git push -u origin main
```

## Editar la rutina

`js/data.js` contiene días, ejercicios, series, descansos, técnica y músculos. Las animaciones están en `js/poses.js` (una por ejercicio, con la misma `id`).

Si cambias archivos y la app no se actualiza en el celular, sube el número de `VERSION` en `sw.js`.
