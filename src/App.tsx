import { Routes, Route } from "react-router-dom";
import PublicHome from "./pages/PublicHome";
import StationAdminDashboard from "./pages/StationAdminDashboard";
import SuperAdminDashboard from "./pages/SuperAdminDashboard";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PublicHome />} />

      {/* Station Admin (aliases) */}
      <Route path="/admin" element={<StationAdminDashboard />} />
      <Route path="/station-admin" element={<StationAdminDashboard />} />
      <Route path="/stationadmin" element={<StationAdminDashboard />} />

      {/* Super Admin (aliases) */}
      <Route path="/superadmin" element={<SuperAdminDashboard />} />
      <Route path="/super-admin" element={<SuperAdminDashboard />} />

      <Route path="*" element={<PublicHome />} />
    </Routes>
  );
}