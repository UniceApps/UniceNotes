# Data guide

Accounts, grades and timetables stay on the device: UniceNotes never uploads them to a server of its own. See [Network](#network) for what leaves it.
All keys are listed in `src/utils/storage.ts`.

## SecureStore

<p align="center">
  <img src="https://docs.expo.dev/static/images/packages/expo-secure-store.png" alt="SecureStore" width="50"/>
</p>

Encrypted storage backed by the iOS Keychain / Android Keystore. On iOS the items stay on the device (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: no backup, no transfer to a new iPhone) and are wiped on the first launch after a reinstall. Signing out of UniCA or SoWeSign also clears the cookies and storage of every WebView (CAS, ENT services).

- `adeid`: ADE timetable code, either a student number or a program id ending with `-VET`
- `pronote`: PronoteCampus account (login, single-use app token renewed at each sign-in, device id, browser id, name); the password is typed on the university CAS page and never reaches the app, and grades stay in memory only, except the overall average (see `averageHistory`)
- `unica`: UniCA account details read from the university CAS success page after sign-in (CAS login, student number, name, email, program code, enrolment year, account end date); the student card id is never kept; removed on sign-out
- `izly`: Izly session (tokens, QR code signing key, one-time code seed and counter, 6-digit secret code, name) and last known balance; removed on sign-out
- `sowesign`: SoWeSign session (access token, long-lived refresh token, student id), student name and cached courses; the password is typed on the official SoWeSign page and never reaches the app; removed on sign-out

## AsyncStorage

<p align="center">
  <img src="https://docs.expo.dev/static/images/packages/expo-file-system.png" alt="AsyncStorage" width="50"/>
</p>

Unencrypted key-value storage for non-sensitive preferences.

- `theme`: selected color palette (`azur`, `menthe`, `lavande`, `ambre`)
- `themeSeason`: seasonal theme forced once on everyone (`noel-2026`), removed when the season ends
- `themeBeforeSeason`: theme chosen before the seasonal theme, given back when the season ends
- `haptics`: `"false"` when haptic feedback is disabled
- `holidays`: `"false"` when French (metropolitan) public holidays are hidden from the timetable and home screen
- `liveActivities`: `"false"` when the iOS Live Activity is disabled
- `liveActivityEnded`: last class of the day whose Live Activity was ended ahead of time (iOS removes it 5 min after the class), so it is not started again
- `notifications`: `"false"` when the exam (DS) reminders are disabled
- `oobeCompleted`: version of the first-launch setup last completed (`OOBE_VERSION` in `src/constants/config.ts`; legacy `"true"` counts as 1); the setup runs again while it is lower
- `roomsTab`: `true` when the free rooms tab replaces the Notes tab
- `secureStorageVersion`: `1` once the SecureStore items were rewritten as device-only (or wiped on a fresh install); kept by "clear all data"
- `releaseNotesVersion`: last app version whose release notes were shown
- `adeProjectOverride`: ADE project (school year) picked manually, absent in automatic mode
- `adeProjects`: ADE project list with its download date, reused for a week
- `favoriteRooms`: ids of the pinned rooms (3 max)
- `pinnedBuilding`: key of the free rooms tree level (campus, building, floor…) pinned at the top and opened by default (1 max)
- `pinnedApps`: ids of the ENT services pinned to the home screen's quick access (3 max)
- `homeWidgets`: order of the home screen widgets (`edt`, `izly`, `average`)
- `exams`: ADE ids of the classes marked as exams (DS), reminded by a local notification 24 h before
- `androidWidgetTimeline`: upcoming classes read by the Android widget
- `averageHistory`: overall PronoteCampus average, one value per day and per grading period, recorded when the app loads the grades and kept for 90 days, drawn on the home screen, the Notes tab and the widget; removed on sign-out
- `androidAverageWidget`: average and curve read by the Android average widget, emptied on sign-out
- `izlyHome`: `false` when the Izly widget (balance and QR code, or invitation) is hidden from the home screen
- `izlyInviteDismissed`: `1` once the home screen's invitation to add an Izly account has been closed
- `pronoteUnavailable`: `1` when PronoteCampus refused the UniCA account at sign-in (students outside Polytech), so the app stops inviting to connect it
- `pronotePeriod`: PronoteCampus grading period picked manually, kept so the grades stay on it when PronoteCampus moves its current period (removed when the period no longer exists)
- `setupInvitesDismissed`: JSON list of the home screen invitations closed by the user (`edt`, `pronote`)
- `pronoteJournal`: beta mode only (`IS_BETA`), PronoteCampus connection steps (no login, password or token, only short token fingerprints), kept across launches to debug sign-in

## File system

- `calendar.json` (document directory): last downloaded timetable with its ADE code and download date, shown while offline
- `rooms.json` (document directory): ADE room tree of the current project, reused for a week

## Native stores

- expo-widgets: classes shown by the iOS widget and average shown by the average widget (timelines in the App Group), the latter emptied on sign-out
- expo-app-intents (iOS `UserDefaults`): `course` catalog (classes of the next 7 days, read by the "Prochain cours" intent) and `entApp` catalog (ENT services)

## Network

Besides the services the user connects to (UniCA, ADE, PronoteCampus, Izly, SoWeSign):

- UniceAPI (`uniceapi.metrixmedia.fr`): asked at launch for the latest version and the current announcement, nothing about the user is sent
- Measure (`ingest.measure.sh`): crashes, performance and the URL, method and status of each request. Some URLs hold an identifier (ADE timetable code, SoWeSign student id, CAS ticket): they must be listed in « Disable HTTP event for URLs » on the Measure dashboard. Headers and bodies are not collected, screenshots are masked
- Expo (`expo-insights`, `expo-observe`): launches and performance metrics
