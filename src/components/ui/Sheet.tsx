import { useCallback, type ReactNode, type RefObject } from 'react';
import { Platform } from 'react-native';

import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/src/theme';

interface SheetProps {
  sheetRef: RefObject<BottomSheetModal | null>;
  onClose?: () => void;
  // push : s'empile sur la feuille ouverte, qui revient ensuite (au lieu de la fermer)
  stack?: boolean;
  // le contenu capte les gestes (dessin) : la feuille ne se ferme plus en glissant dessus
  locked?: boolean;
  children: ReactNode;
}

// feuille flottante modale, ouverte avec sheetRef.current.present()
export function Sheet({ sheetRef, onClose, stack, locked, children }: SheetProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  // iOS : l'inset d'un onglet inclut la barre, que la feuille recouvre
  const bottom = Platform.OS === 'ios' ? (initialWindowMetrics?.insets.bottom ?? insets.bottom) : insets.bottom;

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} opacity={0.5} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior="close" />
    ),
    [],
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      stackBehavior={stack ? 'push' : 'replace'}
      enableDynamicSizing
      enablePanDownToClose
      enableContentPanningGesture={!locked}
      detached
      bottomInset={bottom + 8}
      style={{ marginHorizontal: 12 }}
      backgroundStyle={{ borderRadius: 32, backgroundColor: theme.colors.elevation.level3 }}
      handleIndicatorStyle={{ backgroundColor: theme.colors.onSurfaceVariant }}
      backdropComponent={renderBackdrop}
      onDismiss={onClose}
    >
      <BottomSheetView style={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24 }}>{children}</BottomSheetView>
    </BottomSheetModal>
  );
}
