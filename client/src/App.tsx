import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { DeliveriesPage } from './pages/DeliveriesPage';
import { DeliveryDetailPage } from './pages/DeliveryDetailPage';
import { EggProductionPage } from './pages/EggProductionPage';
import { FeedManagementPage } from './pages/FeedManagementPage';
import { FlocksPage } from './pages/FlocksPage';
import { HealthManagementPage } from './pages/HealthManagementPage';
import { HousesPage } from './pages/HousesPage';
import { LoginPage } from './pages/LoginPage';
import { MyDeliveriesPage } from './pages/MyDeliveriesPage';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { RegisterPage } from './pages/RegisterPage';
import { RoleRestrictedPage } from './pages/RoleRestrictedPage';
import { TodayPage } from './pages/TodayPage';

function SessionLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-paper px-4 text-ink">
      <p className="text-body text-muted">Loading...</p>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) {
    return <SessionLoadingScreen />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AdminManagerRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading, user } = useAuth();
  if (loading) {
    return <SessionLoadingScreen />;
  }
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== 'ADMIN' && user.role !== 'MANAGER') {
    return <RoleRestrictedPage />;
  }
  return <>{children}</>;
}

function ProductionRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading, user } = useAuth();
  if (loading) {
    return <SessionLoadingScreen />;
  }
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  if (
    user.role !== 'ADMIN' &&
    user.role !== 'MANAGER' &&
    user.role !== 'WORKER' &&
    user.role !== 'DISPATCHER'
  ) {
    return <RoleRestrictedPage />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route
            path="/today"
            element={
              <AdminManagerRoute>
                <TodayPage />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/eggs"
            element={
              <ProductionRoute>
                <EggProductionPage />
              </ProductionRoute>
            }
          />
          <Route
            path="/feed"
            element={
              <ProductionRoute>
                <FeedManagementPage />
              </ProductionRoute>
            }
          />
          <Route
            path="/mortality"
            element={
              <AdminManagerRoute>
                <PlaceholderPage title="Mortality" />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/houses"
            element={
              <AdminManagerRoute>
                <HousesPage />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/flocks"
            element={
              <AdminManagerRoute>
                <FlocksPage />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/health"
            element={
              <ProductionRoute>
                <HealthManagementPage />
              </ProductionRoute>
            }
          />
          <Route path="/vaccinations" element={<Navigate to="/health" replace />} />
          <Route
            path="/hatchery"
            element={
              <AdminManagerRoute>
                <PlaceholderPage title="Hatchery" />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/finance"
            element={
              <AdminManagerRoute>
                <PlaceholderPage title="Finance" />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/suppliers"
            element={
              <AdminManagerRoute>
                <PlaceholderPage title="Suppliers" />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/customers-orders"
            element={
              <AdminManagerRoute>
                <PlaceholderPage title="Customers and orders" />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <AdminManagerRoute>
                <PlaceholderPage title="Reports" />
              </AdminManagerRoute>
            }
          />
          <Route
            path="/users"
            element={
              <AdminManagerRoute>
                <PlaceholderPage title="Users" />
              </AdminManagerRoute>
            }
          />

          <Route
            path="/deliveries"
            element={
              <ProtectedRoute>
                <DeliveriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-deliveries"
            element={
              <ProtectedRoute>
                <MyDeliveriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-deliveries/:deliveryId"
            element={
              <ProtectedRoute>
                <DeliveryDetailPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
