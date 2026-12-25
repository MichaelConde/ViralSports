// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Spanish Castilian (`es`).
class AppLocalizationsEs extends AppLocalizations {
  AppLocalizationsEs([String locale = 'es']) : super(locale);

  @override
  String get appTitle => 'ViralSports';

  @override
  String get navHome => 'Inicio';

  @override
  String get navResults => 'Resultados';

  @override
  String get navTeams => 'Equipos';

  @override
  String get navAccount => 'Cuenta';

  @override
  String get retry => 'Reintentar';

  @override
  String get loadMore => 'Cargar más';

  @override
  String get cancel => 'Cancelar';

  @override
  String get save => 'Guardar';

  @override
  String get delete => 'Borrar';

  @override
  String get close => 'Cerrar';

  @override
  String get loading => 'Cargando';

  @override
  String get emptyList => 'Aquí no hay nada todavía.';

  @override
  String get agoJustNow => 'hace un momento';

  @override
  String agoMinutes(int minutes) {
    return 'hace $minutes min';
  }

  @override
  String agoHours(int hours) {
    return 'hace $hours h';
  }

  @override
  String agoDays(int days) {
    String _temp0 = intl.Intl.pluralLogic(
      days,
      locale: localeName,
      other: 'hace $days días',
      one: 'hace 1 día',
    );
    return '$_temp0';
  }

  @override
  String offlineBanner(String age) {
    return 'Sin conexión · datos de $age';
  }

  @override
  String updatedAgo(String age) {
    return 'Actualizado $age';
  }

  @override
  String publishedOn(DateTime date) {
    final intl.DateFormat dateDateFormat = intl.DateFormat.yMMMMd(localeName);
    final String dateString = dateDateFormat.format(date);

    return 'Publicado el $dateString';
  }

  @override
  String get errorNetwork =>
      'Sin conexión. Revisa tu red e inténtalo de nuevo.';

  @override
  String get errorTimeout =>
      'El servidor tarda demasiado en responder. Inténtalo de nuevo.';

  @override
  String get errorValidationFailed => 'Revisa los datos: alguno no es válido.';

  @override
  String get errorUnauthenticated => 'Tienes que iniciar sesión.';

  @override
  String get errorForbidden => 'No tienes permiso para hacer esto.';

  @override
  String get errorForbiddenTeam =>
      'Solo los editores de este equipo pueden hacerlo.';

  @override
  String get errorNotFound => 'No lo encontramos. Puede que se haya borrado.';

  @override
  String get errorConflict =>
      'No se pudo completar: el contenido cambió mientras tanto.';

  @override
  String get errorEmailTaken => 'Ya existe una cuenta con ese correo.';

  @override
  String get errorDisplayNameTaken => 'Ese nombre visible ya está en uso.';

  @override
  String get errorInvalidCredentials => 'Correo o contraseña incorrectos.';

  @override
  String get errorInvalidResetToken => 'El código no es válido o ha caducado.';

  @override
  String get errorEditWindowExpired =>
      'Ya pasaron los 15 minutos para editar o borrar.';

  @override
  String get errorPostTooSoon =>
      'Espera unos segundos antes de volver a publicar.';

  @override
  String get errorPostHourlyLimit =>
      'Has llegado al máximo de 30 mensajes por hora.';

  @override
  String errorRateLimited(int seconds) {
    return 'Demasiadas peticiones. Inténtalo en $seconds s.';
  }

  @override
  String get errorRateLimitedNoTime =>
      'Demasiadas peticiones. Espera un momento.';

  @override
  String get errorPayloadTooLarge => 'La imagen supera 5 MB.';

  @override
  String get errorUnsupportedMedia =>
      'Solo se admiten imágenes JPEG, PNG o WebP.';

  @override
  String get errorTooManyStreams =>
      'Hay demasiadas conexiones en directo. Volvemos a intentarlo enseguida.';

  @override
  String get errorNotActivatable =>
      'La fuente no se puede activar con esta configuración.';

  @override
  String get errorInternal => 'Algo falló en el servidor. Inténtalo más tarde.';

  @override
  String get errorUnknown => 'Algo salió mal. Inténtalo de nuevo.';

  @override
  String get sessionExpired => 'Tu sesión caducó. Vuelve a entrar.';

  @override
  String get homeYourMatches => 'Partidos de tus equipos';

  @override
  String get homeLiveNow => 'En directo ahora';

  @override
  String get homeNextMatches => 'Próximos partidos';

  @override
  String get homeNoMatches =>
      'No hay partidos en directo ni previstos para las próximas horas.';

  @override
  String get homeFollowedNews => 'Noticias de tus equipos';

  @override
  String get homeLatestNews => 'Últimas noticias';

  @override
  String get homeFollowedExternal => 'Tus equipos en otros medios';

  @override
  String get homeLatestExternal => 'En otros medios';

  @override
  String get homeFollowHint =>
      'Sigue a tus equipos para ver primero sus noticias y partidos.';

  @override
  String get homeFollowHintAction => 'Elegir equipos';

  @override
  String get sourcesAndCredits => 'Fuentes y créditos';

  @override
  String get teamsSearchHint => 'Buscar equipo';

  @override
  String get teamsAllSports => 'Todos';

  @override
  String get teamsEmpty => 'No hay equipos con ese nombre.';

  @override
  String get teamsFollowed => 'Tus equipos';

  @override
  String get teamsAll => 'Todos los equipos';

  @override
  String get follow => 'Seguir';

  @override
  String get following => 'Siguiendo';

  @override
  String followSemantics(String team) {
    return 'Seguir a $team';
  }

  @override
  String unfollowSemantics(String team) {
    return 'Dejar de seguir a $team';
  }

  @override
  String get teamLive => 'En directo';

  @override
  String get teamUpcoming => 'Próximos partidos';

  @override
  String get teamNoUpcoming => 'No hay partidos programados.';

  @override
  String get teamLastResult => 'Último resultado';

  @override
  String get teamNews => 'Noticias';

  @override
  String get teamNoNews => 'Todavía no hay noticias de este equipo.';

  @override
  String get teamExternal => 'En otros medios';

  @override
  String get teamStandings => 'Clasificación';

  @override
  String get standingsPosition => 'Pos.';

  @override
  String get standingsPlayed => 'PJ';

  @override
  String get standingsWon => 'G';

  @override
  String get standingsDrawn => 'E';

  @override
  String get standingsLost => 'P';

  @override
  String get standingsPoints => 'Pts';

  @override
  String standingsSemantics(
    String competition,
    String position,
    String points,
    int played,
  ) {
    return '$competition: posición $position, $points puntos en $played partidos';
  }

  @override
  String get standingsByEditor => 'Datos cargados por el editor del equipo';

  @override
  String teamRoster(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Plantilla · $count jugadores',
      one: 'Plantilla · 1 jugador',
      zero: 'Plantilla sin datos',
    );
    return '$_temp0';
  }

  @override
  String get rosterTitle => 'Plantilla';

  @override
  String rosterShirt(int number) {
    return 'Dorsal $number';
  }

  @override
  String get teamForum => 'Foro del equipo';

  @override
  String teamForumSummary(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count hilos',
      one: '1 hilo',
      zero: 'Todavía no hay hilos',
    );
    return '$_temp0';
  }

  @override
  String get teamWriteNews => 'Escribir noticia';

  @override
  String newsBy(String author) {
    return 'Por $author';
  }

  @override
  String get newsNoAuthor => 'Redacción';

  @override
  String newsBasedOn(String source) {
    return 'Basada en información de $source';
  }

  @override
  String newsOpenSource(String source) {
    return 'Ver la nota original en $source';
  }

  @override
  String get newsRelatedTeams => 'Equipos relacionados';

  @override
  String get newsDraft => 'Borrador: solo lo ven los editores del equipo';

  @override
  String get newsOwnBadge => 'ViralSports';

  @override
  String get externalBadge => 'Medio externo';

  @override
  String externalReadOn(String source) {
    return 'Leer en $source';
  }

  @override
  String externalReadFullOn(String source) {
    return 'Leer la nota completa en $source';
  }

  @override
  String externalAttributionSemantics(String attribution) {
    return 'Fuente de la noticia: $attribution';
  }

  @override
  String externalPublishedAt(DateTime date) {
    final intl.DateFormat dateDateFormat = intl.DateFormat.yMMMMd(localeName);
    final String dateString = dateDateFormat.format(date);

    return 'Publicado el $dateString';
  }

  @override
  String externalOriginalLanguage(String language) {
    String _temp0 = intl.Intl.selectLogic(language, {
      'en': 'inglés',
      'pt': 'portugués',
      'fr': 'francés',
      'it': 'italiano',
      'de': 'alemán',
      'other': 'otro idioma',
    });
    return 'Texto original en $_temp0. No se traduce para respetar los derechos del medio.';
  }

  @override
  String externalExcerptNotice(String source) {
    return 'Esto es un extracto. La nota completa está en $source.';
  }

  @override
  String externalLinkOnlyNotice(String source) {
    return '$source solo permite mostrar el titular. Lee la nota en su web.';
  }

  @override
  String get externalOpenError =>
      'No se pudo abrir la nota original. Inténtalo de nuevo.';

  @override
  String externalImageCredit(String source) {
    return 'Imagen: $source';
  }

  @override
  String get sourcesIntro =>
      'Estos son los medios de los que mostramos noticias. Cada una enseña siempre la fuente, solo lo que permite su licencia y el enlace a la nota original.';

  @override
  String get sourcesOwnContent =>
      'Las noticias propias las escriben los editores de cada equipo. Cuando se basan en otro medio, lo citan y enlazan.';

  @override
  String get sourcesModeLinkOnly => 'Titular y enlace a la nota';

  @override
  String get sourcesModeSnippet =>
      'Titular, extracto que publica el propio medio y enlace';

  @override
  String sourcesModeFullText(String license) {
    return 'Texto completo bajo licencia $license';
  }

  @override
  String sourcesVisit(String source) {
    return 'Visitar $source';
  }

  @override
  String get sourcesNews => 'Noticias';

  @override
  String get sourcesData => 'Marcadores y clasificaciones';

  @override
  String get sourcesEmpty => 'Todavía no hay medios externos activos.';

  @override
  String get resultsToday => 'Hoy';

  @override
  String get resultsYesterday => 'Ayer';

  @override
  String get resultsTomorrow => 'Mañana';

  @override
  String get resultsEmpty => 'No hay partidos este día.';

  @override
  String get resultsNoCompetition => 'Otros partidos';

  @override
  String get statusScheduled => 'Programado';

  @override
  String get statusLive => 'En directo';

  @override
  String get statusFinished => 'Final';

  @override
  String get statusPostponed => 'Aplazado';

  @override
  String get statusCancelled => 'Cancelado';

  @override
  String get statusHalfTime => 'Descanso';

  @override
  String matchMinute(int minute) {
    return 'Min. $minute';
  }

  @override
  String matchMinuteInjury(int minute, int extra) {
    return 'Min. $minute+$extra';
  }

  @override
  String matchScoreSemantics(
    String team1,
    String score1,
    String team2,
    String score2,
    String status,
  ) {
    return '$team1 $score1, $team2 $score2. $status';
  }

  @override
  String matchNoScoreSemantics(String team1, String team2, String status) {
    return '$team1 contra $team2. $status';
  }

  @override
  String get matchStaleWarning =>
      'Puede que este dato no esté al día: la fuente no responde. Mostramos el último marcador guardado.';

  @override
  String matchDataSourceOpen(String source) {
    return 'Ver el origen de los datos: $source';
  }

  @override
  String get matchManual => 'Marcador cargado a mano por el editor';

  @override
  String get matchLiveOn => 'Actualización en directo';

  @override
  String get matchReconnecting => 'Reconectando…';

  @override
  String get matchGoals => 'Goles';

  @override
  String get matchOwnGoal => 'en propia puerta';

  @override
  String get matchPenaltyGoal => 'de penalti';

  @override
  String matchHalfTimeScore(String score) {
    return 'Al descanso: $score';
  }

  @override
  String matchPenaltiesScore(String score) {
    return 'Penaltis: $score';
  }

  @override
  String get matchHome => 'Local';

  @override
  String get matchEditScore => 'Corregir marcador';

  @override
  String get matchStatusField => 'Estado';

  @override
  String matchScoreOf(String team) {
    return 'Tanteo de $team';
  }

  @override
  String get matchMinuteField => 'Minuto (opcional)';

  @override
  String get matchPeriodField => 'Periodo (opcional)';

  @override
  String get matchPeriodHint => '2.ª parte, Set 3, 4.º cuarto…';

  @override
  String get matchScoreSaved => 'Marcador actualizado';

  @override
  String get matchReleaseOverride => 'Volver al dato automático';

  @override
  String get matchOverrideReleased =>
      'Se muestra de nuevo el dato del proveedor';

  @override
  String get periodFirstHalf => '1.ª parte';

  @override
  String get periodSecondHalf => '2.ª parte';

  @override
  String get periodExtraTime => 'Prórroga';

  @override
  String get periodPenalties => 'Penaltis';

  @override
  String get forumEmpty => 'Todavía no hay hilos. Abre el primero.';

  @override
  String get forumPinned => 'Fijado';

  @override
  String get forumHidden => 'Oculto';

  @override
  String get forumNewThread => 'Nuevo hilo';

  @override
  String get forumLoginToPost => 'Entra para publicar';

  @override
  String get forumLoginToReply => 'Entra para responder';

  @override
  String forumThreadMeta(int count, String age) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count mensajes',
      one: '1 mensaje',
    );
    return '$_temp0 · último $age';
  }

  @override
  String get forumDeletedUser => 'Usuario eliminado';

  @override
  String get forumThreadTitleField => 'Título del hilo';

  @override
  String get forumBodyField => 'Mensaje';

  @override
  String get forumPublish => 'Publicar';

  @override
  String get forumReplyHint => 'Escribe una respuesta';

  @override
  String get forumSend => 'Enviar respuesta';

  @override
  String get forumPostHidden => 'Mensaje oculto por moderación';

  @override
  String get forumPostHiddenForEditors =>
      'Oculto por moderación. Solo lo ven los editores.';

  @override
  String get forumPostDeleted => 'Mensaje borrado por su autor';

  @override
  String get forumEdited => 'editado';

  @override
  String get forumEdit => 'Editar';

  @override
  String get forumEditTitle => 'Editar mensaje';

  @override
  String get forumReport => 'Reportar';

  @override
  String get forumHide => 'Ocultar';

  @override
  String get forumRestore => 'Restaurar';

  @override
  String get forumPin => 'Fijar hilo';

  @override
  String get forumUnpin => 'Quitar fijado';

  @override
  String get forumHideThread => 'Ocultar hilo';

  @override
  String get forumRestoreThread => 'Restaurar hilo';

  @override
  String forumPostActions(String author) {
    return 'Acciones del mensaje de $author';
  }

  @override
  String get forumThreadActions => 'Acciones del hilo';

  @override
  String forumEditWindow(String time) {
    return 'Puedes editarlo o borrarlo hasta las $time';
  }

  @override
  String get forumDeleteConfirm =>
      '¿Borrar este mensaje? No se puede deshacer.';

  @override
  String get forumReportTitle => 'Reportar mensaje';

  @override
  String get forumReasonSpam => 'Spam';

  @override
  String get forumReasonOffensive => 'Ofensivo';

  @override
  String get forumReasonHarassment => 'Acoso';

  @override
  String get forumReasonOther => 'Otro';

  @override
  String get forumReportNote => 'Comentario (opcional)';

  @override
  String get forumReportSent =>
      'Gracias. Los editores del equipo lo revisarán.';

  @override
  String get forumReportSend => 'Enviar reporte';

  @override
  String get login => 'Entrar';

  @override
  String get register => 'Crear cuenta';

  @override
  String get logout => 'Salir';

  @override
  String get loggedOut => 'Has salido de tu cuenta.';

  @override
  String get emailField => 'Correo electrónico';

  @override
  String get passwordField => 'Contraseña';

  @override
  String get passwordHelp => 'Mínimo 10 caracteres.';

  @override
  String get displayNameField => 'Nombre visible';

  @override
  String get displayNameHelp => 'Es el nombre que verán en el foro.';

  @override
  String get forgotPassword => '¿Olvidaste tu contraseña?';

  @override
  String get noAccount => '¿No tienes cuenta? Crea una';

  @override
  String get haveAccount => '¿Ya tienes cuenta? Entra';

  @override
  String get validationRequired => 'Este campo es obligatorio.';

  @override
  String get validationEmail => 'Escribe un correo válido.';

  @override
  String get validationPassword =>
      'La contraseña debe tener al menos 10 caracteres.';

  @override
  String validationLength(int min, int max) {
    return 'Entre $min y $max caracteres.';
  }

  @override
  String validationMax(int max) {
    return 'Máximo $max caracteres.';
  }

  @override
  String get validationUrl =>
      'Escribe un enlace completo que empiece por https://';

  @override
  String get validationSourcePair =>
      'El nombre del medio y el enlace van juntos.';

  @override
  String get recoverTitle => 'Recuperar contraseña';

  @override
  String get recoverIntro =>
      'Te enviaremos un correo con un código para crear una contraseña nueva.';

  @override
  String get recoverSend => 'Enviar código';

  @override
  String get recoverSent =>
      'Si el correo tiene cuenta, recibirás un código en unos minutos.';

  @override
  String get recoverHaveCode => 'Ya tengo un código';

  @override
  String get recoverCodeField => 'Código del correo';

  @override
  String get recoverNewPassword => 'Nueva contraseña';

  @override
  String get recoverSubmit => 'Cambiar contraseña';

  @override
  String get recoverDone => 'Contraseña cambiada. Entra con la nueva.';

  @override
  String get accountGuestIntro =>
      'Puedes leer todo sin cuenta. Para publicar en los foros, entra o crea una cuenta.';

  @override
  String accountHello(String name) {
    return 'Hola, $name';
  }

  @override
  String accountEditorOf(String teams) {
    return 'Editor de $teams';
  }

  @override
  String get accountAdmin => 'Administración';

  @override
  String get accountChangeName => 'Cambiar nombre visible';

  @override
  String get accountNameSaved => 'Nombre actualizado';

  @override
  String get accountDelete => 'Borrar mi cuenta';

  @override
  String get accountDeleteExplain =>
      'Tus mensajes quedarán como «Usuario eliminado» y perderás el rol de editor. Escribe tu contraseña para confirmar.';

  @override
  String get accountDeleted => 'Tu cuenta se ha borrado.';

  @override
  String get accountModeration => 'Cola de moderación';

  @override
  String get accountAbout =>
      'ViralSports es un proyecto personal. Los equipos y noticias de ejemplo son ficticios.';

  @override
  String get editorNewsTitle => 'Nueva noticia';

  @override
  String get editorTeamField => 'Equipo';

  @override
  String get editorTitleField => 'Titular';

  @override
  String get editorSummaryField => 'Entradilla';

  @override
  String get editorBodyField => 'Texto';

  @override
  String get editorSourceSection => '¿Se basa en otro medio?';

  @override
  String get editorSourceHelp =>
      'Cita y enlaza la nota original. Escribe con tus palabras: no copies el texto del medio.';

  @override
  String get editorSourceName => 'Nombre del medio';

  @override
  String get editorSourceUrl => 'Enlace a la nota original';

  @override
  String get editorCover => 'Foto de portada';

  @override
  String get editorCoverPick => 'Elegir foto';

  @override
  String get editorCoverRemove => 'Quitar foto';

  @override
  String get editorCoverHelp =>
      'Solo fotos propias o con permiso. JPEG, PNG o WebP de hasta 5 MB.';

  @override
  String get editorUploading => 'Subiendo foto…';

  @override
  String get editorPublishNow => 'Publicar ahora';

  @override
  String get editorSaveDraft => 'Guardar borrador';

  @override
  String get editorPublished => 'Noticia publicada';

  @override
  String get editorDraftSaved => 'Borrador guardado';

  @override
  String get editorOnlyEditors =>
      'Solo los editores de un equipo pueden escribir noticias.';

  @override
  String get moderationTitle => 'Moderación';

  @override
  String get moderationEmpty => 'No hay reportes pendientes.';

  @override
  String moderationReason(String reason) {
    String _temp0 = intl.Intl.selectLogic(reason, {
      'spam': 'Spam',
      'ofensivo': 'Ofensivo',
      'acoso': 'Acoso',
      'other': 'Otro',
    });
    return '$_temp0';
  }

  @override
  String moderationReportedBy(String name) {
    return 'Reportado por $name';
  }

  @override
  String moderationWhere(String thread, String team) {
    return 'En «$thread» · $team';
  }

  @override
  String get moderationHide => 'Ocultar mensaje';

  @override
  String get moderationDismiss => 'Descartar';

  @override
  String get moderationResolved => 'Reporte resuelto';

  @override
  String get moderationOnlyEditors =>
      'La cola de reportes es para editores y administración.';

  @override
  String get moderationOpenThread => 'Ver hilo';
}
