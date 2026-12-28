import React from "react";
import ReactDOM from "react-dom/client";
import "bootstrap/dist/css/bootstrap.min.css";
import "./index.css";
import App from "./App";
import AuthProvider from "./context/AuthContext";
import SettingsProvider from "./context/SettingsContext";

ReactDOM.createRoot(document.getElementById("root")).render(
  <SettingsProvider>
    <AuthProvider>
      <App />
    </AuthProvider>
  </SettingsProvider>
);
