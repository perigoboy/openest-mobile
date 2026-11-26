// src/routes/navigationRef.js
// Front-1 — permite navegar de FORA da árvore de telas (ex.: do banner de
// notificação in-app, montado no App ao lado do NavigationContainer).
import { createNavigationContainerRef } from "@react-navigation/native";

export const navigationRef = createNavigationContainerRef();

// Abre a conversa correspondente (mesmo destino do deep link / toque na push).
export function navigateToChat(conversationId, contact) {
  if (!navigationRef.isReady() || conversationId == null || conversationId === "") return false;
  navigationRef.navigate("Chat", { conversationId, contact });
  return true;
}

// Abre "Quem curtiu você" (toque no aviso de nova curtida).
export function navigateToLikes() {
  if (!navigationRef.isReady()) return false;
  navigationRef.navigate("Likes", { from: "Matches" });
  return true;
}

// Abre o hub de uma comunidade (ex.: toque no aviso "você foi adicionado").
export function navigateToCommunity(communityId) {
  if (!navigationRef.isReady() || communityId == null || communityId === "") return false;
  navigationRef.navigate("Community", { communityId });
  return true;
}
