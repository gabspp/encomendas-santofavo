import { Routes, Route, Outlet } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { BottomNav } from "@/components/layout/BottomNav";
import HojeAmanha from "@/pages/HojeAmanha";
import Calendario from "@/pages/Calendario";
import PorProducao from "@/pages/PorProducao";
import PorEntrega from "@/pages/PorEntrega";
import SoBolos from "@/pages/SoBolos";
import SoPdm from "@/pages/SoPdm";
import SoPascoa from "@/pages/SoPascoa";
import SoSobremesas from "@/pages/SoSobremesas";
import Planejamento from "@/pages/Planejamento";
import PlanejamentoLojas from "@/pages/PlanejamentoLojas";
import HistoricoSobras from "@/pages/HistoricoSobras";
import HistoricoProducao from "@/pages/HistoricoProducao";
import Estoque from "@/pages/Estoque";
import Login from "@/pages/Login";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";

function AppLayout() {
  return (
    <div className="flex h-screen bg-brand-cream overflow-hidden">
      {/* Sidebar: visible on md+ */}
      <Sidebar />

      <main className="flex-1 overflow-y-auto">
        {/* Extra bottom padding on mobile for the bottom nav bar */}
        <div className="max-w-screen-2xl mx-auto p-4 md:p-6 pb-20 md:pb-6">
          <Outlet />
        </div>
      </main>

      {/* Bottom nav: visible on mobile only */}
      <BottomNav />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        
        {/* Protected Routes inside App Layout */}
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<HojeAmanha />} />
          <Route path="/calendario" element={<Calendario />} />
          <Route path="/producao" element={<PorProducao />} />
          <Route path="/entrega" element={<PorEntrega />} />
          <Route path="/bolos" element={<SoBolos />} />
          <Route path="/pdm" element={<SoPdm />} />
          <Route path="/sobremesas" element={<SoSobremesas />} />
          <Route path="/pascoa" element={<SoPascoa />} />
          <Route path="/planejamento" element={<Planejamento />} />
          <Route path="/planejamento-lojas" element={<PlanejamentoLojas />} />
          <Route path="/estoque" element={<Estoque />} />
          <Route path="/historico-sobras" element={<HistoricoSobras />} />
          <Route path="/historico-producao" element={<HistoricoProducao />} />
          <Route path="*" element={<HojeAmanha />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
