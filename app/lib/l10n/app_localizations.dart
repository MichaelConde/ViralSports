import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations;
import 'package:intl/intl.dart' as intl;

import 'app_localizations_es.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegates.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        ...GlobalMaterialLocalizations.delegates,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('es')];

  /// Nombre de la app.
  ///
  /// In es, this message translates to:
  /// **'ViralSports'**
  String get appTitle;

  /// No description provided for @navHome.
  ///
  /// In es, this message translates to:
  /// **'Inicio'**
  String get navHome;

  /// No description provided for @navResults.
  ///
  /// In es, this message translates to:
  /// **'Resultados'**
  String get navResults;

  /// No description provided for @navTeams.
  ///
  /// In es, this message translates to:
  /// **'Equipos'**
  String get navTeams;

  /// No description provided for @navAccount.
  ///
  /// In es, this message translates to:
  /// **'Cuenta'**
  String get navAccount;

  /// No description provided for @retry.
  ///
  /// In es, this message translates to:
  /// **'Reintentar'**
  String get retry;

  /// No description provided for @loadMore.
  ///
  /// In es, this message translates to:
  /// **'Cargar más'**
  String get loadMore;

  /// No description provided for @cancel.
  ///
  /// In es, this message translates to:
  /// **'Cancelar'**
  String get cancel;

  /// No description provided for @save.
  ///
  /// In es, this message translates to:
  /// **'Guardar'**
  String get save;

  /// No description provided for @delete.
  ///
  /// In es, this message translates to:
  /// **'Borrar'**
  String get delete;

  /// No description provided for @close.
  ///
  /// In es, this message translates to:
  /// **'Cerrar'**
  String get close;

  /// No description provided for @loading.
  ///
  /// In es, this message translates to:
  /// **'Cargando'**
  String get loading;

  /// No description provided for @emptyList.
  ///
  /// In es, this message translates to:
  /// **'Aquí no hay nada todavía.'**
  String get emptyList;

  /// No description provided for @agoJustNow.
  ///
  /// In es, this message translates to:
  /// **'hace un momento'**
  String get agoJustNow;

  /// No description provided for @agoMinutes.
  ///
  /// In es, this message translates to:
  /// **'hace {minutes} min'**
  String agoMinutes(int minutes);

  /// No description provided for @agoHours.
  ///
  /// In es, this message translates to:
  /// **'hace {hours} h'**
  String agoHours(int hours);

  /// No description provided for @agoDays.
  ///
  /// In es, this message translates to:
  /// **'{days, plural, =1{hace 1 día} other{hace {days} días}}'**
  String agoDays(int days);

  /// Aviso cuando se muestra la copia guardada en el teléfono. age = «hace 5 min».
  ///
  /// In es, this message translates to:
  /// **'Sin conexión · datos de {age}'**
  String offlineBanner(String age);

  /// No description provided for @updatedAgo.
  ///
  /// In es, this message translates to:
  /// **'Actualizado {age}'**
  String updatedAgo(String age);

  /// No description provided for @publishedOn.
  ///
  /// In es, this message translates to:
  /// **'Publicado el {date}'**
  String publishedOn(DateTime date);

  /// No description provided for @errorNetwork.
  ///
  /// In es, this message translates to:
  /// **'Sin conexión. Revisa tu red e inténtalo de nuevo.'**
  String get errorNetwork;

  /// No description provided for @errorTimeout.
  ///
  /// In es, this message translates to:
  /// **'El servidor tarda demasiado en responder. Inténtalo de nuevo.'**
  String get errorTimeout;

  /// No description provided for @errorValidationFailed.
  ///
  /// In es, this message translates to:
  /// **'Revisa los datos: alguno no es válido.'**
  String get errorValidationFailed;

  /// No description provided for @errorUnauthenticated.
  ///
  /// In es, this message translates to:
  /// **'Tienes que iniciar sesión.'**
  String get errorUnauthenticated;

  /// No description provided for @errorForbidden.
  ///
  /// In es, this message translates to:
  /// **'No tienes permiso para hacer esto.'**
  String get errorForbidden;

  /// No description provided for @errorForbiddenTeam.
  ///
  /// In es, this message translates to:
  /// **'Solo los editores de este equipo pueden hacerlo.'**
  String get errorForbiddenTeam;

  /// No description provided for @errorNotFound.
  ///
  /// In es, this message translates to:
  /// **'No lo encontramos. Puede que se haya borrado.'**
  String get errorNotFound;

  /// No description provided for @errorConflict.
  ///
  /// In es, this message translates to:
  /// **'No se pudo completar: el contenido cambió mientras tanto.'**
  String get errorConflict;

  /// No description provided for @errorEmailTaken.
  ///
  /// In es, this message translates to:
  /// **'Ya existe una cuenta con ese correo.'**
  String get errorEmailTaken;

  /// No description provided for @errorDisplayNameTaken.
  ///
  /// In es, this message translates to:
  /// **'Ese nombre visible ya está en uso.'**
  String get errorDisplayNameTaken;

  /// No description provided for @errorInvalidCredentials.
  ///
  /// In es, this message translates to:
  /// **'Correo o contraseña incorrectos.'**
  String get errorInvalidCredentials;

  /// No description provided for @errorInvalidResetToken.
  ///
  /// In es, this message translates to:
  /// **'El código no es válido o ha caducado.'**
  String get errorInvalidResetToken;

  /// No description provided for @errorEditWindowExpired.
  ///
  /// In es, this message translates to:
  /// **'Ya pasaron los 15 minutos para editar o borrar.'**
  String get errorEditWindowExpired;

  /// No description provided for @errorPostTooSoon.
  ///
  /// In es, this message translates to:
  /// **'Espera unos segundos antes de volver a publicar.'**
  String get errorPostTooSoon;

  /// No description provided for @errorPostHourlyLimit.
  ///
  /// In es, this message translates to:
  /// **'Has llegado al máximo de 30 mensajes por hora.'**
  String get errorPostHourlyLimit;

  /// No description provided for @errorRateLimited.
  ///
  /// In es, this message translates to:
  /// **'Demasiadas peticiones. Inténtalo en {seconds} s.'**
  String errorRateLimited(int seconds);

  /// No description provided for @errorRateLimitedNoTime.
  ///
  /// In es, this message translates to:
  /// **'Demasiadas peticiones. Espera un momento.'**
  String get errorRateLimitedNoTime;

  /// No description provided for @errorPayloadTooLarge.
  ///
  /// In es, this message translates to:
  /// **'La imagen supera 5 MB.'**
  String get errorPayloadTooLarge;

  /// No description provided for @errorUnsupportedMedia.
  ///
  /// In es, this message translates to:
  /// **'Solo se admiten imágenes JPEG, PNG o WebP.'**
  String get errorUnsupportedMedia;

  /// No description provided for @errorTooManyStreams.
  ///
  /// In es, this message translates to:
  /// **'Hay demasiadas conexiones en directo. Volvemos a intentarlo enseguida.'**
  String get errorTooManyStreams;

  /// No description provided for @errorNotActivatable.
  ///
  /// In es, this message translates to:
  /// **'La fuente no se puede activar con esta configuración.'**
  String get errorNotActivatable;

  /// No description provided for @errorInternal.
  ///
  /// In es, this message translates to:
  /// **'Algo falló en el servidor. Inténtalo más tarde.'**
  String get errorInternal;

  /// No description provided for @errorUnknown.
  ///
  /// In es, this message translates to:
  /// **'Algo salió mal. Inténtalo de nuevo.'**
  String get errorUnknown;

  /// No description provided for @sessionExpired.
  ///
  /// In es, this message translates to:
  /// **'Tu sesión caducó. Vuelve a entrar.'**
  String get sessionExpired;

  /// No description provided for @homeYourMatches.
  ///
  /// In es, this message translates to:
  /// **'Partidos de tus equipos'**
  String get homeYourMatches;

  /// No description provided for @homeLiveNow.
  ///
  /// In es, this message translates to:
  /// **'En directo ahora'**
  String get homeLiveNow;

  /// No description provided for @homeNextMatches.
  ///
  /// In es, this message translates to:
  /// **'Próximos partidos'**
  String get homeNextMatches;

  /// No description provided for @homeNoMatches.
  ///
  /// In es, this message translates to:
  /// **'No hay partidos en directo ni previstos para las próximas horas.'**
  String get homeNoMatches;

  /// No description provided for @homeFollowedNews.
  ///
  /// In es, this message translates to:
  /// **'Noticias de tus equipos'**
  String get homeFollowedNews;

  /// No description provided for @homeLatestNews.
  ///
  /// In es, this message translates to:
  /// **'Últimas noticias'**
  String get homeLatestNews;

  /// No description provided for @homeFollowedExternal.
  ///
  /// In es, this message translates to:
  /// **'Tus equipos en otros medios'**
  String get homeFollowedExternal;

  /// No description provided for @homeLatestExternal.
  ///
  /// In es, this message translates to:
  /// **'En otros medios'**
  String get homeLatestExternal;

  /// No description provided for @homeFollowHint.
  ///
  /// In es, this message translates to:
  /// **'Sigue a tus equipos para ver primero sus noticias y partidos.'**
  String get homeFollowHint;

  /// No description provided for @homeFollowHintAction.
  ///
  /// In es, this message translates to:
  /// **'Elegir equipos'**
  String get homeFollowHintAction;

  /// No description provided for @sourcesAndCredits.
  ///
  /// In es, this message translates to:
  /// **'Fuentes y créditos'**
  String get sourcesAndCredits;

  /// No description provided for @teamsSearchHint.
  ///
  /// In es, this message translates to:
  /// **'Buscar equipo'**
  String get teamsSearchHint;

  /// No description provided for @teamsAllSports.
  ///
  /// In es, this message translates to:
  /// **'Todos'**
  String get teamsAllSports;

  /// No description provided for @teamsEmpty.
  ///
  /// In es, this message translates to:
  /// **'No hay equipos con ese nombre.'**
  String get teamsEmpty;

  /// No description provided for @teamsFollowed.
  ///
  /// In es, this message translates to:
  /// **'Tus equipos'**
  String get teamsFollowed;

  /// No description provided for @teamsAll.
  ///
  /// In es, this message translates to:
  /// **'Todos los equipos'**
  String get teamsAll;

  /// No description provided for @follow.
  ///
  /// In es, this message translates to:
  /// **'Seguir'**
  String get follow;

  /// No description provided for @following.
  ///
  /// In es, this message translates to:
  /// **'Siguiendo'**
  String get following;

  /// No description provided for @followSemantics.
  ///
  /// In es, this message translates to:
  /// **'Seguir a {team}'**
  String followSemantics(String team);

  /// No description provided for @unfollowSemantics.
  ///
  /// In es, this message translates to:
  /// **'Dejar de seguir a {team}'**
  String unfollowSemantics(String team);

  /// No description provided for @teamLive.
  ///
  /// In es, this message translates to:
  /// **'En directo'**
  String get teamLive;

  /// No description provided for @teamUpcoming.
  ///
  /// In es, this message translates to:
  /// **'Próximos partidos'**
  String get teamUpcoming;

  /// No description provided for @teamNoUpcoming.
  ///
  /// In es, this message translates to:
  /// **'No hay partidos programados.'**
  String get teamNoUpcoming;

  /// No description provided for @teamLastResult.
  ///
  /// In es, this message translates to:
  /// **'Último resultado'**
  String get teamLastResult;

  /// No description provided for @teamNews.
  ///
  /// In es, this message translates to:
  /// **'Noticias'**
  String get teamNews;

  /// No description provided for @teamNoNews.
  ///
  /// In es, this message translates to:
  /// **'Todavía no hay noticias de este equipo.'**
  String get teamNoNews;

  /// No description provided for @teamExternal.
  ///
  /// In es, this message translates to:
  /// **'En otros medios'**
  String get teamExternal;

  /// No description provided for @teamStandings.
  ///
  /// In es, this message translates to:
  /// **'Clasificación'**
  String get teamStandings;

  /// No description provided for @standingsPosition.
  ///
  /// In es, this message translates to:
  /// **'Pos.'**
  String get standingsPosition;

  /// No description provided for @standingsPlayed.
  ///
  /// In es, this message translates to:
  /// **'PJ'**
  String get standingsPlayed;

  /// No description provided for @standingsWon.
  ///
  /// In es, this message translates to:
  /// **'G'**
  String get standingsWon;

  /// No description provided for @standingsDrawn.
  ///
  /// In es, this message translates to:
  /// **'E'**
  String get standingsDrawn;

  /// No description provided for @standingsLost.
  ///
  /// In es, this message translates to:
  /// **'P'**
  String get standingsLost;

  /// No description provided for @standingsPoints.
  ///
  /// In es, this message translates to:
  /// **'Pts'**
  String get standingsPoints;

  /// No description provided for @standingsSemantics.
  ///
  /// In es, this message translates to:
  /// **'{competition}: posición {position}, {points} puntos en {played} partidos'**
  String standingsSemantics(
    String competition,
    String position,
    String points,
    int played,
  );

  /// No description provided for @standingsByEditor.
  ///
  /// In es, this message translates to:
  /// **'Datos cargados por el editor del equipo'**
  String get standingsByEditor;

  /// No description provided for @teamRoster.
  ///
  /// In es, this message translates to:
  /// **'{count, plural, =0{Plantilla sin datos} =1{Plantilla · 1 jugador} other{Plantilla · {count} jugadores}}'**
  String teamRoster(int count);

  /// No description provided for @rosterTitle.
  ///
  /// In es, this message translates to:
  /// **'Plantilla'**
  String get rosterTitle;

  /// No description provided for @rosterShirt.
  ///
  /// In es, this message translates to:
  /// **'Dorsal {number}'**
  String rosterShirt(int number);

  /// No description provided for @teamForum.
  ///
  /// In es, this message translates to:
  /// **'Foro del equipo'**
  String get teamForum;

  /// No description provided for @teamForumSummary.
  ///
  /// In es, this message translates to:
  /// **'{count, plural, =0{Todavía no hay hilos} =1{1 hilo} other{{count} hilos}}'**
  String teamForumSummary(int count);

  /// No description provided for @teamWriteNews.
  ///
  /// In es, this message translates to:
  /// **'Escribir noticia'**
  String get teamWriteNews;

  /// No description provided for @newsBy.
  ///
  /// In es, this message translates to:
  /// **'Por {author}'**
  String newsBy(String author);

  /// No description provided for @newsNoAuthor.
  ///
  /// In es, this message translates to:
  /// **'Redacción'**
  String get newsNoAuthor;

  /// No description provided for @newsBasedOn.
  ///
  /// In es, this message translates to:
  /// **'Basada en información de {source}'**
  String newsBasedOn(String source);

  /// No description provided for @newsOpenSource.
  ///
  /// In es, this message translates to:
  /// **'Ver la nota original en {source}'**
  String newsOpenSource(String source);

  /// No description provided for @newsRelatedTeams.
  ///
  /// In es, this message translates to:
  /// **'Equipos relacionados'**
  String get newsRelatedTeams;

  /// No description provided for @newsDraft.
  ///
  /// In es, this message translates to:
  /// **'Borrador: solo lo ven los editores del equipo'**
  String get newsDraft;

  /// No description provided for @newsOwnBadge.
  ///
  /// In es, this message translates to:
  /// **'ViralSports'**
  String get newsOwnBadge;

  /// Etiqueta que distingue una noticia de otro medio de una noticia propia.
  ///
  /// In es, this message translates to:
  /// **'Medio externo'**
  String get externalBadge;

  /// No description provided for @externalReadOn.
  ///
  /// In es, this message translates to:
  /// **'Leer en {source}'**
  String externalReadOn(String source);

  /// No description provided for @externalReadFullOn.
  ///
  /// In es, this message translates to:
  /// **'Leer la nota completa en {source}'**
  String externalReadFullOn(String source);

  /// No description provided for @externalAttributionSemantics.
  ///
  /// In es, this message translates to:
  /// **'Fuente de la noticia: {attribution}'**
  String externalAttributionSemantics(String attribution);

  /// No description provided for @externalPublishedAt.
  ///
  /// In es, this message translates to:
  /// **'Publicado el {date}'**
  String externalPublishedAt(DateTime date);

  /// No description provided for @externalOriginalLanguage.
  ///
  /// In es, this message translates to:
  /// **'Texto original en {language, select, en{inglés} pt{portugués} fr{francés} it{italiano} de{alemán} other{otro idioma}}. No se traduce para respetar los derechos del medio.'**
  String externalOriginalLanguage(String language);

  /// No description provided for @externalExcerptNotice.
  ///
  /// In es, this message translates to:
  /// **'Esto es un extracto. La nota completa está en {source}.'**
  String externalExcerptNotice(String source);

  /// No description provided for @externalLinkOnlyNotice.
  ///
  /// In es, this message translates to:
  /// **'{source} solo permite mostrar el titular. Lee la nota en su web.'**
  String externalLinkOnlyNotice(String source);

  /// Error al abrir el enlace del medio.
  ///
  /// In es, this message translates to:
  /// **'No se pudo abrir la nota original. Inténtalo de nuevo.'**
  String get externalOpenError;

  /// No description provided for @externalImageCredit.
  ///
  /// In es, this message translates to:
  /// **'Imagen: {source}'**
  String externalImageCredit(String source);

  /// No description provided for @sourcesIntro.
  ///
  /// In es, this message translates to:
  /// **'Estos son los medios de los que mostramos noticias. Cada una enseña siempre la fuente, solo lo que permite su licencia y el enlace a la nota original.'**
  String get sourcesIntro;

  /// No description provided for @sourcesOwnContent.
  ///
  /// In es, this message translates to:
  /// **'Las noticias propias las escriben los editores de cada equipo. Cuando se basan en otro medio, lo citan y enlazan.'**
  String get sourcesOwnContent;

  /// No description provided for @sourcesModeLinkOnly.
  ///
  /// In es, this message translates to:
  /// **'Titular y enlace a la nota'**
  String get sourcesModeLinkOnly;

  /// No description provided for @sourcesModeSnippet.
  ///
  /// In es, this message translates to:
  /// **'Titular, extracto que publica el propio medio y enlace'**
  String get sourcesModeSnippet;

  /// No description provided for @sourcesModeFullText.
  ///
  /// In es, this message translates to:
  /// **'Texto completo bajo licencia {license}'**
  String sourcesModeFullText(String license);

  /// No description provided for @sourcesVisit.
  ///
  /// In es, this message translates to:
  /// **'Visitar {source}'**
  String sourcesVisit(String source);

  /// No description provided for @sourcesNews.
  ///
  /// In es, this message translates to:
  /// **'Noticias'**
  String get sourcesNews;

  /// No description provided for @sourcesData.
  ///
  /// In es, this message translates to:
  /// **'Marcadores y clasificaciones'**
  String get sourcesData;

  /// No description provided for @sourcesEmpty.
  ///
  /// In es, this message translates to:
  /// **'Todavía no hay medios externos activos.'**
  String get sourcesEmpty;

  /// No description provided for @resultsToday.
  ///
  /// In es, this message translates to:
  /// **'Hoy'**
  String get resultsToday;

  /// No description provided for @resultsYesterday.
  ///
  /// In es, this message translates to:
  /// **'Ayer'**
  String get resultsYesterday;

  /// No description provided for @resultsTomorrow.
  ///
  /// In es, this message translates to:
  /// **'Mañana'**
  String get resultsTomorrow;

  /// No description provided for @resultsEmpty.
  ///
  /// In es, this message translates to:
  /// **'No hay partidos este día.'**
  String get resultsEmpty;

  /// No description provided for @resultsNoCompetition.
  ///
  /// In es, this message translates to:
  /// **'Otros partidos'**
  String get resultsNoCompetition;

  /// No description provided for @statusScheduled.
  ///
  /// In es, this message translates to:
  /// **'Programado'**
  String get statusScheduled;

  /// No description provided for @statusLive.
  ///
  /// In es, this message translates to:
  /// **'En directo'**
  String get statusLive;

  /// No description provided for @statusFinished.
  ///
  /// In es, this message translates to:
  /// **'Final'**
  String get statusFinished;

  /// No description provided for @statusPostponed.
  ///
  /// In es, this message translates to:
  /// **'Aplazado'**
  String get statusPostponed;

  /// No description provided for @statusCancelled.
  ///
  /// In es, this message translates to:
  /// **'Cancelado'**
  String get statusCancelled;

  /// No description provided for @statusHalfTime.
  ///
  /// In es, this message translates to:
  /// **'Descanso'**
  String get statusHalfTime;

  /// No description provided for @matchMinute.
  ///
  /// In es, this message translates to:
  /// **'Min. {minute}'**
  String matchMinute(int minute);

  /// No description provided for @matchMinuteInjury.
  ///
  /// In es, this message translates to:
  /// **'Min. {minute}+{extra}'**
  String matchMinuteInjury(int minute, int extra);

  /// No description provided for @matchScoreSemantics.
  ///
  /// In es, this message translates to:
  /// **'{team1} {score1}, {team2} {score2}. {status}'**
  String matchScoreSemantics(
    String team1,
    String score1,
    String team2,
    String score2,
    String status,
  );

  /// No description provided for @matchNoScoreSemantics.
  ///
  /// In es, this message translates to:
  /// **'{team1} contra {team2}. {status}'**
  String matchNoScoreSemantics(String team1, String team2, String status);

  /// No description provided for @matchStaleWarning.
  ///
  /// In es, this message translates to:
  /// **'Puede que este dato no esté al día: la fuente no responde. Mostramos el último marcador guardado.'**
  String get matchStaleWarning;

  /// No description provided for @matchDataSourceOpen.
  ///
  /// In es, this message translates to:
  /// **'Ver el origen de los datos: {source}'**
  String matchDataSourceOpen(String source);

  /// No description provided for @matchManual.
  ///
  /// In es, this message translates to:
  /// **'Marcador cargado a mano por el editor'**
  String get matchManual;

  /// No description provided for @matchLiveOn.
  ///
  /// In es, this message translates to:
  /// **'Actualización en directo'**
  String get matchLiveOn;

  /// No description provided for @matchReconnecting.
  ///
  /// In es, this message translates to:
  /// **'Reconectando…'**
  String get matchReconnecting;

  /// No description provided for @matchGoals.
  ///
  /// In es, this message translates to:
  /// **'Goles'**
  String get matchGoals;

  /// No description provided for @matchOwnGoal.
  ///
  /// In es, this message translates to:
  /// **'en propia puerta'**
  String get matchOwnGoal;

  /// No description provided for @matchPenaltyGoal.
  ///
  /// In es, this message translates to:
  /// **'de penalti'**
  String get matchPenaltyGoal;

  /// No description provided for @matchHalfTimeScore.
  ///
  /// In es, this message translates to:
  /// **'Al descanso: {score}'**
  String matchHalfTimeScore(String score);

  /// No description provided for @matchPenaltiesScore.
  ///
  /// In es, this message translates to:
  /// **'Penaltis: {score}'**
  String matchPenaltiesScore(String score);

  /// No description provided for @matchHome.
  ///
  /// In es, this message translates to:
  /// **'Local'**
  String get matchHome;

  /// No description provided for @matchEditScore.
  ///
  /// In es, this message translates to:
  /// **'Corregir marcador'**
  String get matchEditScore;

  /// No description provided for @matchStatusField.
  ///
  /// In es, this message translates to:
  /// **'Estado'**
  String get matchStatusField;

  /// No description provided for @matchScoreOf.
  ///
  /// In es, this message translates to:
  /// **'Tanteo de {team}'**
  String matchScoreOf(String team);

  /// No description provided for @matchMinuteField.
  ///
  /// In es, this message translates to:
  /// **'Minuto (opcional)'**
  String get matchMinuteField;

  /// No description provided for @matchPeriodField.
  ///
  /// In es, this message translates to:
  /// **'Periodo (opcional)'**
  String get matchPeriodField;

  /// No description provided for @matchPeriodHint.
  ///
  /// In es, this message translates to:
  /// **'2.ª parte, Set 3, 4.º cuarto…'**
  String get matchPeriodHint;

  /// No description provided for @matchScoreSaved.
  ///
  /// In es, this message translates to:
  /// **'Marcador actualizado'**
  String get matchScoreSaved;

  /// No description provided for @matchReleaseOverride.
  ///
  /// In es, this message translates to:
  /// **'Volver al dato automático'**
  String get matchReleaseOverride;

  /// No description provided for @matchOverrideReleased.
  ///
  /// In es, this message translates to:
  /// **'Se muestra de nuevo el dato del proveedor'**
  String get matchOverrideReleased;

  /// No description provided for @periodFirstHalf.
  ///
  /// In es, this message translates to:
  /// **'1.ª parte'**
  String get periodFirstHalf;

  /// No description provided for @periodSecondHalf.
  ///
  /// In es, this message translates to:
  /// **'2.ª parte'**
  String get periodSecondHalf;

  /// No description provided for @periodExtraTime.
  ///
  /// In es, this message translates to:
  /// **'Prórroga'**
  String get periodExtraTime;

  /// No description provided for @periodPenalties.
  ///
  /// In es, this message translates to:
  /// **'Penaltis'**
  String get periodPenalties;

  /// No description provided for @forumEmpty.
  ///
  /// In es, this message translates to:
  /// **'Todavía no hay hilos. Abre el primero.'**
  String get forumEmpty;

  /// No description provided for @forumPinned.
  ///
  /// In es, this message translates to:
  /// **'Fijado'**
  String get forumPinned;

  /// No description provided for @forumHidden.
  ///
  /// In es, this message translates to:
  /// **'Oculto'**
  String get forumHidden;

  /// No description provided for @forumNewThread.
  ///
  /// In es, this message translates to:
  /// **'Nuevo hilo'**
  String get forumNewThread;

  /// No description provided for @forumLoginToPost.
  ///
  /// In es, this message translates to:
  /// **'Entra para publicar'**
  String get forumLoginToPost;

  /// No description provided for @forumLoginToReply.
  ///
  /// In es, this message translates to:
  /// **'Entra para responder'**
  String get forumLoginToReply;

  /// No description provided for @forumThreadMeta.
  ///
  /// In es, this message translates to:
  /// **'{count, plural, =1{1 mensaje} other{{count} mensajes}} · último {age}'**
  String forumThreadMeta(int count, String age);

  /// No description provided for @forumDeletedUser.
  ///
  /// In es, this message translates to:
  /// **'Usuario eliminado'**
  String get forumDeletedUser;

  /// No description provided for @forumThreadTitleField.
  ///
  /// In es, this message translates to:
  /// **'Título del hilo'**
  String get forumThreadTitleField;

  /// No description provided for @forumBodyField.
  ///
  /// In es, this message translates to:
  /// **'Mensaje'**
  String get forumBodyField;

  /// No description provided for @forumPublish.
  ///
  /// In es, this message translates to:
  /// **'Publicar'**
  String get forumPublish;

  /// No description provided for @forumReplyHint.
  ///
  /// In es, this message translates to:
  /// **'Escribe una respuesta'**
  String get forumReplyHint;

  /// No description provided for @forumSend.
  ///
  /// In es, this message translates to:
  /// **'Enviar respuesta'**
  String get forumSend;

  /// No description provided for @forumPostHidden.
  ///
  /// In es, this message translates to:
  /// **'Mensaje oculto por moderación'**
  String get forumPostHidden;

  /// No description provided for @forumPostHiddenForEditors.
  ///
  /// In es, this message translates to:
  /// **'Oculto por moderación. Solo lo ven los editores.'**
  String get forumPostHiddenForEditors;

  /// No description provided for @forumPostDeleted.
  ///
  /// In es, this message translates to:
  /// **'Mensaje borrado por su autor'**
  String get forumPostDeleted;

  /// No description provided for @forumEdited.
  ///
  /// In es, this message translates to:
  /// **'editado'**
  String get forumEdited;

  /// No description provided for @forumEdit.
  ///
  /// In es, this message translates to:
  /// **'Editar'**
  String get forumEdit;

  /// No description provided for @forumEditTitle.
  ///
  /// In es, this message translates to:
  /// **'Editar mensaje'**
  String get forumEditTitle;

  /// No description provided for @forumReport.
  ///
  /// In es, this message translates to:
  /// **'Reportar'**
  String get forumReport;

  /// No description provided for @forumHide.
  ///
  /// In es, this message translates to:
  /// **'Ocultar'**
  String get forumHide;

  /// No description provided for @forumRestore.
  ///
  /// In es, this message translates to:
  /// **'Restaurar'**
  String get forumRestore;

  /// No description provided for @forumPin.
  ///
  /// In es, this message translates to:
  /// **'Fijar hilo'**
  String get forumPin;

  /// No description provided for @forumUnpin.
  ///
  /// In es, this message translates to:
  /// **'Quitar fijado'**
  String get forumUnpin;

  /// No description provided for @forumHideThread.
  ///
  /// In es, this message translates to:
  /// **'Ocultar hilo'**
  String get forumHideThread;

  /// No description provided for @forumRestoreThread.
  ///
  /// In es, this message translates to:
  /// **'Restaurar hilo'**
  String get forumRestoreThread;

  /// No description provided for @forumPostActions.
  ///
  /// In es, this message translates to:
  /// **'Acciones del mensaje de {author}'**
  String forumPostActions(String author);

  /// No description provided for @forumThreadActions.
  ///
  /// In es, this message translates to:
  /// **'Acciones del hilo'**
  String get forumThreadActions;

  /// No description provided for @forumEditWindow.
  ///
  /// In es, this message translates to:
  /// **'Puedes editarlo o borrarlo hasta las {time}'**
  String forumEditWindow(String time);

  /// No description provided for @forumDeleteConfirm.
  ///
  /// In es, this message translates to:
  /// **'¿Borrar este mensaje? No se puede deshacer.'**
  String get forumDeleteConfirm;

  /// No description provided for @forumReportTitle.
  ///
  /// In es, this message translates to:
  /// **'Reportar mensaje'**
  String get forumReportTitle;

  /// No description provided for @forumReasonSpam.
  ///
  /// In es, this message translates to:
  /// **'Spam'**
  String get forumReasonSpam;

  /// No description provided for @forumReasonOffensive.
  ///
  /// In es, this message translates to:
  /// **'Ofensivo'**
  String get forumReasonOffensive;

  /// No description provided for @forumReasonHarassment.
  ///
  /// In es, this message translates to:
  /// **'Acoso'**
  String get forumReasonHarassment;

  /// No description provided for @forumReasonOther.
  ///
  /// In es, this message translates to:
  /// **'Otro'**
  String get forumReasonOther;

  /// No description provided for @forumReportNote.
  ///
  /// In es, this message translates to:
  /// **'Comentario (opcional)'**
  String get forumReportNote;

  /// No description provided for @forumReportSent.
  ///
  /// In es, this message translates to:
  /// **'Gracias. Los editores del equipo lo revisarán.'**
  String get forumReportSent;

  /// No description provided for @forumReportSend.
  ///
  /// In es, this message translates to:
  /// **'Enviar reporte'**
  String get forumReportSend;

  /// No description provided for @login.
  ///
  /// In es, this message translates to:
  /// **'Entrar'**
  String get login;

  /// No description provided for @register.
  ///
  /// In es, this message translates to:
  /// **'Crear cuenta'**
  String get register;

  /// No description provided for @logout.
  ///
  /// In es, this message translates to:
  /// **'Salir'**
  String get logout;

  /// No description provided for @loggedOut.
  ///
  /// In es, this message translates to:
  /// **'Has salido de tu cuenta.'**
  String get loggedOut;

  /// No description provided for @emailField.
  ///
  /// In es, this message translates to:
  /// **'Correo electrónico'**
  String get emailField;

  /// No description provided for @passwordField.
  ///
  /// In es, this message translates to:
  /// **'Contraseña'**
  String get passwordField;

  /// No description provided for @passwordHelp.
  ///
  /// In es, this message translates to:
  /// **'Mínimo 10 caracteres.'**
  String get passwordHelp;

  /// No description provided for @displayNameField.
  ///
  /// In es, this message translates to:
  /// **'Nombre visible'**
  String get displayNameField;

  /// No description provided for @displayNameHelp.
  ///
  /// In es, this message translates to:
  /// **'Es el nombre que verán en el foro.'**
  String get displayNameHelp;

  /// No description provided for @forgotPassword.
  ///
  /// In es, this message translates to:
  /// **'¿Olvidaste tu contraseña?'**
  String get forgotPassword;

  /// No description provided for @noAccount.
  ///
  /// In es, this message translates to:
  /// **'¿No tienes cuenta? Crea una'**
  String get noAccount;

  /// No description provided for @haveAccount.
  ///
  /// In es, this message translates to:
  /// **'¿Ya tienes cuenta? Entra'**
  String get haveAccount;

  /// No description provided for @validationRequired.
  ///
  /// In es, this message translates to:
  /// **'Este campo es obligatorio.'**
  String get validationRequired;

  /// No description provided for @validationEmail.
  ///
  /// In es, this message translates to:
  /// **'Escribe un correo válido.'**
  String get validationEmail;

  /// No description provided for @validationPassword.
  ///
  /// In es, this message translates to:
  /// **'La contraseña debe tener al menos 10 caracteres.'**
  String get validationPassword;

  /// No description provided for @validationLength.
  ///
  /// In es, this message translates to:
  /// **'Entre {min} y {max} caracteres.'**
  String validationLength(int min, int max);

  /// No description provided for @validationMax.
  ///
  /// In es, this message translates to:
  /// **'Máximo {max} caracteres.'**
  String validationMax(int max);

  /// No description provided for @validationUrl.
  ///
  /// In es, this message translates to:
  /// **'Escribe un enlace completo que empiece por https://'**
  String get validationUrl;

  /// No description provided for @validationSourcePair.
  ///
  /// In es, this message translates to:
  /// **'El nombre del medio y el enlace van juntos.'**
  String get validationSourcePair;

  /// No description provided for @recoverTitle.
  ///
  /// In es, this message translates to:
  /// **'Recuperar contraseña'**
  String get recoverTitle;

  /// No description provided for @recoverIntro.
  ///
  /// In es, this message translates to:
  /// **'Te enviaremos un correo con un código para crear una contraseña nueva.'**
  String get recoverIntro;

  /// No description provided for @recoverSend.
  ///
  /// In es, this message translates to:
  /// **'Enviar código'**
  String get recoverSend;

  /// No description provided for @recoverSent.
  ///
  /// In es, this message translates to:
  /// **'Si el correo tiene cuenta, recibirás un código en unos minutos.'**
  String get recoverSent;

  /// No description provided for @recoverHaveCode.
  ///
  /// In es, this message translates to:
  /// **'Ya tengo un código'**
  String get recoverHaveCode;

  /// No description provided for @recoverCodeField.
  ///
  /// In es, this message translates to:
  /// **'Código del correo'**
  String get recoverCodeField;

  /// No description provided for @recoverNewPassword.
  ///
  /// In es, this message translates to:
  /// **'Nueva contraseña'**
  String get recoverNewPassword;

  /// No description provided for @recoverSubmit.
  ///
  /// In es, this message translates to:
  /// **'Cambiar contraseña'**
  String get recoverSubmit;

  /// No description provided for @recoverDone.
  ///
  /// In es, this message translates to:
  /// **'Contraseña cambiada. Entra con la nueva.'**
  String get recoverDone;

  /// No description provided for @accountGuestIntro.
  ///
  /// In es, this message translates to:
  /// **'Puedes leer todo sin cuenta. Para publicar en los foros, entra o crea una cuenta.'**
  String get accountGuestIntro;

  /// No description provided for @accountHello.
  ///
  /// In es, this message translates to:
  /// **'Hola, {name}'**
  String accountHello(String name);

  /// No description provided for @accountEditorOf.
  ///
  /// In es, this message translates to:
  /// **'Editor de {teams}'**
  String accountEditorOf(String teams);

  /// No description provided for @accountAdmin.
  ///
  /// In es, this message translates to:
  /// **'Administración'**
  String get accountAdmin;

  /// No description provided for @accountChangeName.
  ///
  /// In es, this message translates to:
  /// **'Cambiar nombre visible'**
  String get accountChangeName;

  /// No description provided for @accountNameSaved.
  ///
  /// In es, this message translates to:
  /// **'Nombre actualizado'**
  String get accountNameSaved;

  /// No description provided for @accountDelete.
  ///
  /// In es, this message translates to:
  /// **'Borrar mi cuenta'**
  String get accountDelete;

  /// No description provided for @accountDeleteExplain.
  ///
  /// In es, this message translates to:
  /// **'Tus mensajes quedarán como «Usuario eliminado» y perderás el rol de editor. Escribe tu contraseña para confirmar.'**
  String get accountDeleteExplain;

  /// No description provided for @accountDeleted.
  ///
  /// In es, this message translates to:
  /// **'Tu cuenta se ha borrado.'**
  String get accountDeleted;

  /// No description provided for @accountModeration.
  ///
  /// In es, this message translates to:
  /// **'Cola de moderación'**
  String get accountModeration;

  /// No description provided for @accountAbout.
  ///
  /// In es, this message translates to:
  /// **'ViralSports es un proyecto personal. Los equipos y noticias de ejemplo son ficticios.'**
  String get accountAbout;

  /// No description provided for @editorNewsTitle.
  ///
  /// In es, this message translates to:
  /// **'Nueva noticia'**
  String get editorNewsTitle;

  /// No description provided for @editorTeamField.
  ///
  /// In es, this message translates to:
  /// **'Equipo'**
  String get editorTeamField;

  /// No description provided for @editorTitleField.
  ///
  /// In es, this message translates to:
  /// **'Titular'**
  String get editorTitleField;

  /// No description provided for @editorSummaryField.
  ///
  /// In es, this message translates to:
  /// **'Entradilla'**
  String get editorSummaryField;

  /// No description provided for @editorBodyField.
  ///
  /// In es, this message translates to:
  /// **'Texto'**
  String get editorBodyField;

  /// No description provided for @editorSourceSection.
  ///
  /// In es, this message translates to:
  /// **'¿Se basa en otro medio?'**
  String get editorSourceSection;

  /// No description provided for @editorSourceHelp.
  ///
  /// In es, this message translates to:
  /// **'Cita y enlaza la nota original. Escribe con tus palabras: no copies el texto del medio.'**
  String get editorSourceHelp;

  /// No description provided for @editorSourceName.
  ///
  /// In es, this message translates to:
  /// **'Nombre del medio'**
  String get editorSourceName;

  /// No description provided for @editorSourceUrl.
  ///
  /// In es, this message translates to:
  /// **'Enlace a la nota original'**
  String get editorSourceUrl;

  /// No description provided for @editorCover.
  ///
  /// In es, this message translates to:
  /// **'Foto de portada'**
  String get editorCover;

  /// No description provided for @editorCoverPick.
  ///
  /// In es, this message translates to:
  /// **'Elegir foto'**
  String get editorCoverPick;

  /// No description provided for @editorCoverRemove.
  ///
  /// In es, this message translates to:
  /// **'Quitar foto'**
  String get editorCoverRemove;

  /// No description provided for @editorCoverHelp.
  ///
  /// In es, this message translates to:
  /// **'Solo fotos propias o con permiso. JPEG, PNG o WebP de hasta 5 MB.'**
  String get editorCoverHelp;

  /// No description provided for @editorUploading.
  ///
  /// In es, this message translates to:
  /// **'Subiendo foto…'**
  String get editorUploading;

  /// No description provided for @editorPublishNow.
  ///
  /// In es, this message translates to:
  /// **'Publicar ahora'**
  String get editorPublishNow;

  /// No description provided for @editorSaveDraft.
  ///
  /// In es, this message translates to:
  /// **'Guardar borrador'**
  String get editorSaveDraft;

  /// No description provided for @editorPublished.
  ///
  /// In es, this message translates to:
  /// **'Noticia publicada'**
  String get editorPublished;

  /// No description provided for @editorDraftSaved.
  ///
  /// In es, this message translates to:
  /// **'Borrador guardado'**
  String get editorDraftSaved;

  /// No description provided for @editorOnlyEditors.
  ///
  /// In es, this message translates to:
  /// **'Solo los editores de un equipo pueden escribir noticias.'**
  String get editorOnlyEditors;

  /// No description provided for @moderationTitle.
  ///
  /// In es, this message translates to:
  /// **'Moderación'**
  String get moderationTitle;

  /// No description provided for @moderationEmpty.
  ///
  /// In es, this message translates to:
  /// **'No hay reportes pendientes.'**
  String get moderationEmpty;

  /// No description provided for @moderationReason.
  ///
  /// In es, this message translates to:
  /// **'{reason, select, spam{Spam} ofensivo{Ofensivo} acoso{Acoso} other{Otro}}'**
  String moderationReason(String reason);

  /// No description provided for @moderationReportedBy.
  ///
  /// In es, this message translates to:
  /// **'Reportado por {name}'**
  String moderationReportedBy(String name);

  /// No description provided for @moderationWhere.
  ///
  /// In es, this message translates to:
  /// **'En «{thread}» · {team}'**
  String moderationWhere(String thread, String team);

  /// No description provided for @moderationHide.
  ///
  /// In es, this message translates to:
  /// **'Ocultar mensaje'**
  String get moderationHide;

  /// No description provided for @moderationDismiss.
  ///
  /// In es, this message translates to:
  /// **'Descartar'**
  String get moderationDismiss;

  /// No description provided for @moderationResolved.
  ///
  /// In es, this message translates to:
  /// **'Reporte resuelto'**
  String get moderationResolved;

  /// No description provided for @moderationOnlyEditors.
  ///
  /// In es, this message translates to:
  /// **'La cola de reportes es para editores y administración.'**
  String get moderationOnlyEditors;

  /// No description provided for @moderationOpenThread.
  ///
  /// In es, this message translates to:
  /// **'Ver hilo'**
  String get moderationOpenThread;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['es'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'es':
      return AppLocalizationsEs();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
