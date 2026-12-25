# Histórico

`noticias-externas/` es el módulo de medios externos (ADR-002) tal como se hizo en otra conversación, antes de
fusionarlo en `backend/` y `app/` (sesiones 2 a 4). Se conserva solo como referencia: **no es código vivo**.

Diferencias con lo fusionado: usaba JWT (el backend principal usa sesiones opacas), tablas con otros nombres
(`external_article_suppressed`…), errores sin el formato común `{ error: { code, … } }` y su propio repositorio Flutter
en lugar de `ApiClient`. La versión vigente del ADR es [../ADR-002-noticias-externas.md](../ADR-002-noticias-externas.md).
