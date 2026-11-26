// tests/routes/communitiesOrigin.test.js
// Comunidades: o "Voltar" da lista leva para onde a pessoa estava (Descobrir
// ou Conversas). Verificado com um navegador de abas REAL (mesmo tipo do
// AppRoutes): a ida ao hub e a volta não podem apagar o `from` da rota.
import React from "react";
import { Pressable, Text } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";

const Tab = createBottomTabNavigator();

function Lista({ navigation, route }) {
  return (
    <>
      <Text testID="lista-origem">{String(route.params?.from)}</Text>
      <Pressable testID="abrir-hub" onPress={() => navigation.navigate("Community", { communityId: 5 })}>
        <Text>hub</Text>
      </Pressable>
    </>
  );
}

// Mesma chamada do botão Voltar do hub (CommunityHub → voltarParaLista).
function Hub({ navigation }) {
  return (
    <Pressable testID="voltar-lista" onPress={() => navigation.navigate("Communities", undefined, { merge: true })}>
      <Text>voltar</Text>
    </Pressable>
  );
}

const Vazia = () => null;

function montar() {
  const ref = createNavigationContainerRef();
  render(
    <NavigationContainer ref={ref}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="Discovery" component={Vazia} />
        <Tab.Screen name="Matches" component={Vazia} />
        <Tab.Screen name="Communities" component={Lista} />
        <Tab.Screen name="Community" component={Hub} />
      </Tab.Navigator>
    </NavigationContainer>
  );
  return ref;
}

describe("Comunidades — origem do Voltar com o navegador real", () => {
  it("Descobrir → lista → hub → Voltar: a lista ainda sabe que veio do Descobrir", async () => {
    const ref = montar();
    await act(async () => { ref.navigate("Communities", { from: "Discovery" }); });
    expect(screen.getByTestId("lista-origem")).toHaveTextContent("Discovery");

    await act(async () => { fireEvent.press(screen.getByTestId("abrir-hub")); });
    expect(ref.getCurrentRoute().name).toBe("Community");

    await act(async () => { fireEvent.press(screen.getByTestId("voltar-lista")); });
    expect(ref.getCurrentRoute()).toMatchObject({ name: "Communities", params: { from: "Discovery" } });
  });

  it("aberta de novo por Conversas, a origem passa a ser Conversas", async () => {
    const ref = montar();
    await act(async () => { ref.navigate("Communities", { from: "Discovery" }); });
    await act(async () => { ref.navigate("Matches"); });
    await act(async () => { ref.navigate("Communities", { from: "Matches" }); });
    expect(ref.getCurrentRoute().params).toEqual({ from: "Matches" });
  });

  it("sem `merge`, o React Navigation 7 apagaria a origem (motivo do merge no hub)", async () => {
    const ref = montar();
    await act(async () => { ref.navigate("Communities", { from: "Discovery" }); });
    await act(async () => { ref.navigate("Community", { communityId: 5 }); });
    await act(async () => { ref.navigate("Communities"); });
    expect(ref.getCurrentRoute().params?.from).toBeUndefined();
  });
});
