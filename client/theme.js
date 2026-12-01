import { theme as antdTheme } from "antd";

// Prasada branding from the 2024 booklet: Gunmetal base, Harvest Gold accent.
// Gold is the brand accent only; green, amber, and red stay reserved for room
// status. In light mode the primary token is a darker gold because AntD also
// uses colorPrimary for text and links, and #E6A817 fails WCAG AA on white.
export const createAppTheme = (mode = "dark") => {
  const dark = mode === "dark";
  const gold = "#E6A817";
  const goldText = dark ? gold : "#8A6400";
  const success = dark ? "#3DDC84" : "#0B6B3A";
  const warning = dark ? "#FFB800" : "#8A5A00";
  const error = dark ? "#FF8A80" : "#B3261E";
  const info = dark ? "#A9B3BF" : "#5A6673";

  return {
    algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: goldText,
      colorLink: goldText,
      colorSuccess: success,
      colorWarning: warning,
      colorError: error,
      colorInfo: info,
      colorBgBase: dark ? "#1E262B" : "#F3F6F9",
      colorBgLayout: dark ? "#1E262B" : "#F3F6F9",
      colorBgContainer: dark ? "#242E34" : "#FFFFFF",
      colorBgElevated: dark ? "#2A3439" : "#FFFFFF",
      colorText: dark ? "#EDF2F6" : "#11151B",
      colorTextSecondary: dark ? "#A9B3BF" : "#5A6673",
      colorBorder: dark ? "#3A464E" : "#D9E0E7",
      colorSplit: dark ? "rgba(237,242,246,0.10)" : "rgba(17,21,27,0.10)",
      borderRadius: 10,
      fontFamily: '"Public Sans", "Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
    },
    components: {
      Layout: {
        headerBg: dark ? "#1E262B" : "#FFFFFF",
        bodyBg: dark ? "#1E262B" : "#F3F6F9",
        siderBg: dark ? "#1E262B" : "#FFFFFF",
      },
      Menu: dark
        ? {
            darkItemBg: "#1E262B",
            darkSubMenuItemBg: "#1E262B",
            darkItemSelectedBg: gold,
            darkItemSelectedColor: "#2A3439",
          }
        : {
            itemSelectedBg: gold,
            itemSelectedColor: "#2A3439",
          },
      Table: {
        headerBg: dark ? "#242E34" : "#F5F7FA",
        rowHoverBg: dark ? "#2A3439" : "#F0F4F8",
        borderColor: dark ? "#3A464E" : "#D9E0E7",
      },
      Modal: {
        contentBg: dark ? "#242E34" : "#FFFFFF",
        headerBg: dark ? "#242E34" : "#FFFFFF",
      },
      Button: {
        defaultShadow: "none",
        primaryShadow: "none",
        // Gold fills need dark text; white on #E6A817 is only 2.1:1.
        primaryColor: dark ? "#2A3439" : "#FFFFFF",
      },
    },
  };
};

export default createAppTheme("dark");
