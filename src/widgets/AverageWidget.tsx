import type { AverageWidgetProps } from '@/src/types';

// pas de widget hors iOS et Android
export const AverageWidgetInstance = {
  updateSnapshot: (_props: AverageWidgetProps) => {},
};
