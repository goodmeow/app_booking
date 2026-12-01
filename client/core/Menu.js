import React from "react";
import { Avatar, Button, Drawer, Dropdown, Grid, Layout, Space, Typography, theme } from "antd";
import { DownOutlined, LogoutOutlined, MenuOutlined, MoonOutlined, SunOutlined, UserOutlined } from "@ant-design/icons";
import { useThemeMode } from "../theme-mode.js";
import { Link, useHistory, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { isAuthenticated, signout } from "../auth/auth-helper.js";
import { useDetailUserQuery } from "../redux/services/users.js";
import { useGetBrandingQuery, useGetPublicSettingsQuery } from "../redux/services/settings.js";
import { useMenuAccess } from "../auth/use-menu-access.js";
import { brandShowsName } from "./brand-assets.js";
import LanguageSwitcher from "../components/common/LanguageSwitcher.js";

const { Header } = Layout;

const BrandLockup = () => {
  const { t } = useTranslation("common");
  const { token } = theme.useToken();
  const { mode } = useThemeMode();
  const { data: branding } = useGetBrandingQuery();
  const mark = branding?.assets?.mark;
  const wordmark = branding?.assets?.wordmark;
  const showName = brandShowsName(branding);
  return (
    <Link
      to="/"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        textDecoration: "none",
        color: "inherit",
        flexShrink: 0,
      }}
    >
      {mark ? <img src={mark} alt="" style={{ height: 38, width: "auto", display: "block" }} /> : null}
      <span style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {wordmark ? (
          <img
            src={wordmark}
            alt={branding?.brand_name || t("brand.name")}
            style={{ height: 15, width: "auto", display: "block" }}
          />
        ) : null}
        {showName ? (
          <Typography.Text
            style={{
              fontFamily: '"Source Serif 4", Georgia, serif',
              fontSize: 18,
              fontWeight: 600,
              lineHeight: 1,
              letterSpacing: "0.06em",
              color: mode === "dark" ? "#E6A817" : "#FFFFFF",
            }}
          >
            {branding?.brand_name || t("brand.name")}
          </Typography.Text>
        ) : null}
      </span>
    </Link>
  );
};

const MenuLink = ({ to, children }) => {
  const location = useLocation();
  const { mode } = useThemeMode();
  const active = location.pathname === to;
  const activeColor = mode === "dark" ? "#2A3439" : "#FFFFFF";
  return (
    <Link to={to}>
      <Button type={active ? "primary" : "text"} style={active ? { color: activeColor } : { color: "#EDF2F6" }}>
        {children}
      </Button>
    </Link>
  );
};

const Menu = () => {
  const { t } = useTranslation("common");
  const history = useHistory();
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const mobile = !screens.lg;
  const { mode: themeMode, toggle: toggleTheme } = useThemeMode();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const session = isAuthenticated();
  const { can, canManage } = useMenuAccess();
  const { data: currentUser } = useDetailUserQuery(session?.user?._id, { skip: !session?.user?._id });
  const { data: publicSettings } = useGetPublicSettingsQuery();
  const { data: branding } = useGetBrandingQuery();
  const signupEnabled = publicSettings?.self_signup_enabled === true;
  const displayName = currentUser?.name || session?.user?.name;
  const closeDrawer = () => setDrawerOpen(false);
  const handleSignOutClick = () => {
    closeDrawer();
    handleSignout();
  };
  const handleSignout = () => signout(() => history.push("/"));
  const profileItem = session ? { to: `/user/${session.user._id}`, label: t("nav.myProfile") } : null;
  const navItems = [
    ...(session && can("calendar") ? [{ to: "/", label: t("nav.calendar") }] : []),
    ...(canManage ? [{ to: "/app-management", label: t("nav.management") }] : []),
    ...(can("report") ? [{ to: "/report", label: t("nav.report") }] : []),
    ...(!session && signupEnabled ? [{ to: "/signup", label: t("nav.signUp") }] : []),
    ...(!session ? [{ to: "/signin", label: t("nav.signIn") }] : []),
  ];
  const primaryItems = navItems.filter(({ to }) => to === "/" || to === "/app-management" || to === "/report");
  const secondaryItems = navItems.filter(({ to }) => to !== "/" && to !== "/app-management" && to !== "/report");
  const accountMenu = {
    items: [
      { key: "profile", icon: <UserOutlined />, label: t("nav.myProfile") },
      { type: "divider" },
      { key: "signout", danger: true, icon: <LogoutOutlined />, label: t("nav.signOut") },
    ],
    onClick: ({ key }) => {
      if (key === "profile" && profileItem) history.push(profileItem.to);
      if (key === "signout") handleSignout();
    },
  };

  return (
    <>
      <Header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          gap: 24,
          padding: "0 24px",
          background: themeMode === "dark" ? "#2A3439" : "#005C96",
          borderBottom: "1px solid rgba(255,255,255,0.16)",
        }}
      >
        <BrandLockup />
        {!mobile ? (
          <>
            <Space size={4} style={{ flex: 1, minWidth: 0, marginLeft: 8, overflow: "hidden" }}>
              {primaryItems.map(({ to, label }) => (
                <MenuLink key={to} to={to}>
                  {label}
                </MenuLink>
              ))}
            </Space>
            <Space size={4} style={{ marginLeft: 16, flexShrink: 0 }}>
              {secondaryItems.map(({ to, label }) => (
                <MenuLink key={to} to={to}>
                  {label}
                </MenuLink>
              ))}
              <LanguageSwitcher size="small" />
              <Button
                type="text"
                icon={themeMode === "dark" ? <SunOutlined /> : <MoonOutlined />}
                style={{ color: "#EDF2F6" }}
                aria-label={t("nav.toggleTheme")}
                title={t("nav.toggleTheme")}
                onClick={toggleTheme}
              />
              {session ? (
                <Dropdown menu={accountMenu} trigger={["click"]} placement="bottomRight">
                  <Button
                    type="text"
                    aria-label={t("nav.accountMenu", { name: displayName })}
                    style={{
                      color: "#EDF2F6",
                      height: 40,
                      marginLeft: 4,
                      paddingInline: 12,
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.06)",
                    }}
                  >
                    <Space size={8}>
                      <Avatar
                        size={28}
                        icon={<UserOutlined />}
                        style={{
                          background: themeMode === "dark" ? "#E6A817" : "rgba(255,255,255,0.18)",
                          color: themeMode === "dark" ? "#2A3439" : "#FFFFFF",
                        }}
                      />
                      {screens.xl ? (
                        <span
                          style={{
                            maxWidth: 160,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {displayName}
                        </span>
                      ) : null}
                      <DownOutlined style={{ fontSize: 10 }} />
                    </Space>
                  </Button>
                </Dropdown>
              ) : null}
            </Space>
          </>
        ) : (
          <>
            <Button
              type="text"
              icon={themeMode === "dark" ? <SunOutlined /> : <MoonOutlined />}
              style={{ color: "#EDF2F6", marginLeft: "auto" }}
              aria-label={t("nav.toggleTheme")}
              title={t("nav.toggleTheme")}
              onClick={toggleTheme}
            />
            <Button
              type="text"
              icon={<MenuOutlined />}
              style={{ color: "#EDF2F6" }}
              aria-label={t("nav.openMenu")}
              onClick={() => setDrawerOpen(true)}
            />
          </>
        )}
      </Header>

      <Drawer
        title={branding?.brand_name || t("brand.name")}
        placement="right"
        open={drawerOpen}
        onClose={closeDrawer}
        width={280}
      >
        <Space direction="vertical" size="small" style={{ width: "100%" }}>
          {session ? (
            <Typography.Text type="secondary">{t("nav.welcome", { name: displayName })}</Typography.Text>
          ) : null}
          <LanguageSwitcher size="small" />
          {profileItem ? (
            <Link to={profileItem.to} onClick={closeDrawer}>
              <Button block type={location.pathname === profileItem.to ? "primary" : "text"}>
                {profileItem.label}
              </Button>
            </Link>
          ) : null}
          {navItems.map(({ to, label }) => (
            <Link key={to} to={to} onClick={closeDrawer}>
              <Button block type={location.pathname === to ? "primary" : "text"}>
                {label}
              </Button>
            </Link>
          ))}
          {session ? (
            <Button block danger onClick={handleSignOutClick}>
              {t("nav.signOut")}
            </Button>
          ) : null}
        </Space>
      </Drawer>
    </>
  );
};

export default Menu;
