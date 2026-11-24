// tests/components/ScheduleModal.test.js
import React from "react";
import { Platform } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import ScheduleModal, { combineDateAndTime, formatDateTimeLocal } from "../../src/components/ScheduleModal";

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return { Ionicons: (p) => React.createElement(Text, p, p.name) };
});
jest.mock("@react-native-community/datetimepicker", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: (props) => React.createElement(View, { testID: "dtpicker", ...props }),
    DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() },
  };
});

const ORIGINAL_OS = Platform.OS;
afterEach(() => {
  Platform.OS = ORIGINAL_OS;
  jest.clearAllMocks();
});

describe("formatDateTimeLocal", () => {
  it("formata YYYY-MM-DDTHH:mm no horário local", () => {
    expect(formatDateTimeLocal(new Date(2026, 10, 18, 15, 7))).toBe("2026-11-18T15:07");
  });
  it("tolera data inválida", () => {
    expect(formatDateTimeLocal(null)).toBe("");
    expect(formatDateTimeLocal(new Date("lixo"))).toBe("");
  });
});

describe("ScheduleModal", () => {
  function setup(props = {}) {
    const onSubmit = jest.fn();
    const onClose = jest.fn();
    render(
      <ScheduleModal visible contactName="Ana" conversationId={9} otherUserId="u2" onClose={onClose} onSubmit={onSubmit} {...props} />
    );
    return { onSubmit, onClose };
  }

  it("prefill do título com o nome do contato", () => {
    setup();
    expect(screen.getByTestId("schedule-titulo").props.value).toBe("Encontro com Ana");
  });

  it("submit começa desabilitado (sem data) e não envia", () => {
    const { onSubmit } = setup();
    expect(screen.getByTestId("schedule-submit").props.accessibilityState.disabled).toBe(true);
    fireEvent.press(screen.getByTestId("schedule-submit"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("iOS: escolher data+hora (onValueChange + Confirmar) manda o payload no formato do web", () => {
    Platform.OS = "ios";
    const { onSubmit } = setup();
    fireEvent.changeText(screen.getByTestId("schedule-local"), "Praça");
    fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
    const picker = screen.getByTestId("schedule-datetimepicker");
    // API nova: nada de `onChange` (depreciado).
    expect(picker.props.onChange).toBeUndefined();
    act(() => {
      picker.props.onValueChange({ nativeEvent: {} }, new Date(2026, 10, 18, 15, 7));
    });
    fireEvent.press(screen.getByTestId("schedule-picker-confirm"));
    expect(screen.queryByTestId("schedule-datetimepicker")).toBeNull();

    fireEvent.press(screen.getByTestId("schedule-submit"));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        conversation_id: 9,
        other_user_id: "u2",
        titulo: "Encontro com Ana",
        scheduled_at: "2026-11-18T15:07",
        local: "Praça",
      })
    );
  });

  describe("Android (diálogo nativo imperativo)", () => {
    beforeEach(() => { Platform.OS = "android"; });

    it("data → hora: mantém o DIA escolhido ao escolher a hora", () => {
      const { onSubmit } = setup();
      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      expect(DateTimePickerAndroid.open).toHaveBeenCalledTimes(1);
      const dateParams = DateTimePickerAndroid.open.mock.calls[0][0];
      expect(dateParams.mode).toBe("date");
      expect(dateParams.onChange).toBeUndefined();
      // Nenhuma prop nativa undefined/null (causa de NullPointerException).
      Object.entries(dateParams).forEach(([k, v]) => expect([k, v == null]).toEqual([k, false]));

      act(() => dateParams.onValueChange({ nativeEvent: {} }, new Date(2026, 11, 3, 0, 0)));
      expect(DateTimePickerAndroid.open).toHaveBeenCalledTimes(2);
      const timeParams = DateTimePickerAndroid.open.mock.calls[1][0];
      expect(timeParams.mode).toBe("time");
      expect(timeParams.value.getDate()).toBe(3);
      Object.entries(timeParams).forEach(([k, v]) => expect([k, v == null]).toEqual([k, false]));

      act(() => timeParams.onValueChange({ nativeEvent: {} }, new Date(2020, 0, 1, 19, 45)));
      fireEvent.press(screen.getByTestId("schedule-submit"));
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ scheduled_at: "2026-12-03T19:45" }));
    });

    it("re-render enquanto o diálogo está aberto NÃO reabre o picker (dia não volta para hoje)", () => {
      setup();
      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      fireEvent.changeText(screen.getByTestId("schedule-local"), "Praça");
      fireEvent.changeText(screen.getByTestId("schedule-nota"), "oi");
      fireEvent.press(screen.getByTestId("schedule-pick-datetime")); // toque duplo
      expect(DateTimePickerAndroid.open).toHaveBeenCalledTimes(1);
    });

    it("minDate é estável entre renders", () => {
      setup();
      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      const primeiro = DateTimePickerAndroid.open.mock.calls[0][0];
      act(() => primeiro.onDismiss());
      fireEvent.changeText(screen.getByTestId("schedule-local"), "x");
      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      const segundo = DateTimePickerAndroid.open.mock.calls[1][0];
      expect(segundo.minimumDate).toBe(primeiro.minimumDate);
    });

    it("cancelar a data ou a hora não define data e libera um novo toque", () => {
      setup();
      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      act(() => DateTimePickerAndroid.open.mock.calls[0][0].onDismiss());
      expect(screen.getByTestId("schedule-submit").props.accessibilityState.disabled).toBe(true);

      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      act(() => DateTimePickerAndroid.open.mock.calls[1][0].onValueChange({}, new Date(2026, 11, 3)));
      act(() => DateTimePickerAndroid.open.mock.calls[2][0].onDismiss());
      expect(screen.getByTestId("schedule-submit").props.accessibilityState.disabled).toBe(true);

      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      expect(DateTimePickerAndroid.open).toHaveBeenCalledTimes(4);
    });

    it("reabrir com data já escolhida parte dela (não de hoje)", () => {
      setup();
      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      act(() => DateTimePickerAndroid.open.mock.calls[0][0].onValueChange({}, new Date(2026, 11, 3)));
      act(() => DateTimePickerAndroid.open.mock.calls[1][0].onValueChange({}, new Date(2026, 0, 1, 20, 0)));
      fireEvent.press(screen.getByTestId("schedule-pick-datetime"));
      const reaberto = DateTimePickerAndroid.open.mock.calls[2][0].value;
      expect([reaberto.getDate(), reaberto.getMonth(), reaberto.getHours()]).toEqual([3, 11, 20]);
    });
  });

  it("combineDateAndTime junta o dia de um com a hora do outro", () => {
    expect(formatDateTimeLocal(combineDateAndTime(new Date(2026, 4, 9), new Date(2000, 0, 1, 8, 5, 33))))
      .toBe("2026-05-09T08:05");
  });

  it("fechar aciona onClose", () => {
    const { onClose } = setup();
    fireEvent.press(screen.getByTestId("schedule-close"));
    expect(onClose).toHaveBeenCalled();
  });
});
