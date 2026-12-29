import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { AVERAGE_WIDGET, renderAverageWidget } from './AverageWidget.android';
import { NEXT_CLASS_WIDGETS, renderNextClassWidget } from './NextClassWidget.android';

// rafraîchissement périodique par Android : une seule tâche pour tous les widgets
registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  if (NEXT_CLASS_WIDGETS.includes(widgetInfo.widgetName)) renderWidget(await renderNextClassWidget(widgetInfo));
  else if (widgetInfo.widgetName === AVERAGE_WIDGET) renderWidget(await renderAverageWidget(widgetInfo));
});
