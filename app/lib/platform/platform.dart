/// The two things that differ between a phone and a browser: showing the live player, and saving the finished video.
/// Both files offer PlayerView, PlayerControl.send, coverPlayer and saveVideo.
library;

export 'phone.dart' if (dart.library.js_interop) 'browser.dart';
