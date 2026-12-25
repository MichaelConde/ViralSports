# Recorridos Maestro

Los cinco recorridos del documento de arquitectura, contra el backend local con la **semilla ficticia**:

| Archivo | Qué comprueba |
|---|---|
| `01_inicio_equipo_noticia.yaml` | Sin cuenta: inicio en español → equipo → noticia. La noticia externa enseña fuente, atribución y «Leer en…». |
| `02_resultados_partido_en_vivo.yaml` | Resultados → partido; el ensayo (`scripts/marcador_ensayo.js`) suma un gol por la API y la app lo recibe por SSE sin recargar. |
| `03_foro_sin_cuenta.yaml` | El foro se lee sin cuenta; no hay «Nuevo hilo» ni caja de respuesta, y responder pide entrar. |
| `04_entrar_y_responder.yaml` | Entrar → responder en un hilo → la respuesta aparece al final, con el aviso de los 15 minutos. |
| `05_editor_publica_modera_corrige.yaml` | La editora del Ribera publica, oculta un mensaje y corrige el marcador; el editor de los Halcones no ve esos botones y la API le responde `FORBIDDEN_TEAM` (`scripts/rechazo_otro_editor.js`). |

`subflows/entrar.yaml` entra con una cuenta de la semilla (recibe `EMAIL` y `SEED_PASSWORD`).

## Preparación

1. Backend con datos limpios (los recorridos 4 y 5 escriben en la base):
   ```
   cd backend
   rm -rf .data/dev           # en PowerShell: Remove-Item -Recurse -Force .data/dev
   npm run seed
   npm run dev                # API en http://localhost:3000/v1
   ```
2. Emulador Android en marcha y la app instalada apuntando al ordenador (`10.0.2.2` es el ordenador visto desde el emulador):
   ```
   cd app
   flutter build apk --debug --dart-define=API_ORIGIN=http://10.0.2.2:3000
   adb install -r build/app/outputs/flutter-apk/app-debug.apk
   ```
3. [Maestro CLI](https://maestro.mobile.dev) instalado.

## Ejecución

```
cd app
maestro test .maestro/ -e API_ORIGIN=http://localhost:3000 -e SEED_PASSWORD=demo-viralsports-2026
```

`config.yaml` fija el orden (1 → 5) y para al primer fallo. Los scripts del ensayo corren en el ordenador, por eso
usan `localhost` aunque la app use `10.0.2.2`. Si no se pasan `-e`, se usan esos mismos valores por defecto
(los de `backend/.env.example`).

Resultado de referencia (sesión 4, emulador Android 16 `google_apis` x86_64 con WHPX, Maestro 2.14.0, semilla limpia):
**5/5 en 3 min 29 s** (sesión 5, con el APK final: 3 min 32 s). Para repetir, vuelve a sembrar antes: el 02 suma un gol y el 05 cambia el marcador y oculta un
mensaje.

### En Windows (como se pasaron en la sesión 4)

Atajo para los pasos 1 y 2: con todo apagado, `.\encender.cmd -DatosDeEjemplo` desde la raíz del proyecto (datos de
ejemplo limpios, backend, emulador y `app-debug.apk` instalado). Después solo faltan las animaciones y `maestro test`.
A mano:

En PowerShell, con el SDK en `C:\Users\micha\develop\android-sdk` y Maestro en `C:\Users\micha\develop\maestro`:

```
$env:ANDROID_HOME = "C:\Users\micha\develop\android-sdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\emulator;C:\Users\micha\develop\maestro\bin;$env:Path"
$env:MAESTRO_CLI_NO_ANALYTICS = "1"; $env:MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED = "true"
emulator -avd viralsports_api36 -no-snapshot-save -no-boot-anim -no-audio    # en otra terminal; tarda ~1 min
adb wait-for-device; adb shell getprop sys.boot_completed                   # repetir hasta que diga 1
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb shell settings put secure stylus_handwriting_enabled 0                   # sin el tutorial de lápiz de Gboard, que tapa la pantalla
cd app; maestro test .maestro/
```

Si un recorrido falla con «device offline», es adb y no la app: espera a que `adb devices` diga `device`, vuelve a
sembrar y repite.

### En un teléfono por USB (sesión 6)

APK compilado con `--dart-define=API_ORIGIN=http://localhost:3000`, `adb -s <serie> reverse tcp:3000 tcp:3000` y
`maestro --device <serie> test .maestro/`. No hace falta quitar animaciones. Con cuenta de Google aparece «¿Guardar
contraseña en Google?»: `subflows/entrar.yaml` lo cierra con «atrás». Si sale `DeviceServerDiedException`, se cayó el
auxiliar de Maestro (en el teléfono de 4 GB, con poca memoria): repite. Al terminar, `adb -s <serie> reverse --remove tcp:3000`.

## Cómo se eligen los elementos

Maestro lee el árbol de accesibilidad de Flutter. Las filas y tarjetas tocables fusionan su texto en una sola etiqueta,
así que se buscan con expresiones regulares (`".*El Ribera prepara el derbi.*"`). La regex de Maestro tiene que casar
con la etiqueta **entera**: por eso los mensajes del foro (que se anuncian como «autor, hace X, texto») y la línea de
estado del partido se buscan con `".*texto.*"`. El marcador se anuncia como
`"Atlético Ribera 1, Montaña CF 0. En directo, Min. 58"`. Las etiquetas de las que dependen estos recorridos están
fijadas en `test/widgets/maestro_selectors_test.dart`: si cambian, falla `flutter test` antes que Maestro.
