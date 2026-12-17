import { useNetworkState } from 'expo-network';

// hors ligne seulement si le système le confirme : état encore inconnu au lancement = en ligne
export function useOnline(): boolean {
  const network = useNetworkState();
  return network.isConnected !== false && network.isInternetReachable !== false;
}
