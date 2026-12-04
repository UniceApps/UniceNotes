const path = require('path');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// calendar-kit 2.5.6 n'est pas prévu pour gesture-handler 3 : zoom de l'edt cassé sur iOS (voir src/shims)
const CALENDAR_BODY = /[\\/]@howljs[\\/]calendar-kit[\\/].*[\\/]CalendarBody\.(tsx|js)$/;
const GESTURE_HANDLER_SHIM = path.resolve(__dirname, 'src/shims/calendar-kit-gesture-handler.ts');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'react-native-gesture-handler' && CALENDAR_BODY.test(context.originModulePath)) {
    return { type: 'sourceFile', filePath: GESTURE_HANDLER_SHIM };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
