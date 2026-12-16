import { View } from 'react-native';

import { router } from 'expo-router';
import { Icon, Text } from 'react-native-paper';

import { showAlert } from '@/src/components/ui/AlertSheet';
import { useAppTheme } from '@/src/theme';
import { haptics } from '@/src/utils/haptics';

// données lues sur le cas, montrées avant chaque connexion (rgpd)
const CONSENT_DATA = [
  { icon: 'account-outline', text: 'Nom, identifiant et adresse mail' },
  { icon: 'card-account-details-outline', text: "Numéro étudiant, formation et année d'inscription" },
  { icon: 'clipboard-text-outline', text: 'Notes et jeton de connexion PronoteCampus' },
];

function ConsentDetails() {
  const c = useAppTheme().colors;

  return (
    <View style={{ gap: 12, marginBottom: 8 }}>
      {CONSENT_DATA.map((item) => (
        <View key={item.icon} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon source={item.icon} size={20} color={c.primary} />
          <Text variant="bodyMedium" style={{ flex: 1 }}>
            {item.text}
          </Text>
        </View>
      ))}
      <Text variant="bodySmall" style={{ color: c.onSurfaceVariant }}>
        Elles servent seulement à afficher ton emploi du temps et tes notes, restent chiffrées sur cet appareil et ne
        sont pas partagées avec des tiers. Tu peux les supprimer à tout moment en te déconnectant.
      </Text>
    </View>
  );
}

// accord d'abord, la page du cas s'ouvre une fois la feuille fermée
export function openUnicaLogin() {
  haptics('light');
  showAlert({
    title: 'Tes données UniCA',
    message: "Pour se connecter, l'app récupère depuis le CAS de l'université :",
    icon: 'shield-account-outline',
    content: <ConsentDetails />,
    buttons: [
      { text: "J'accepte", onPress: () => router.push('/unica-login') },
      { text: 'Refuser', style: 'cancel' },
    ],
  });
}
