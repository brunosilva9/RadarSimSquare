import { lazy, Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { LanguageToggle } from './components/LanguageToggle.js';
import { TrainingNotice } from './components/TrainingNotice.js';
import { Data } from './routes/Data.js';
import { Home } from './routes/Home.js';
import { Individual } from './routes/Individual.js';
import { Login } from './routes/Login.js';
import { useAuthStore } from './state/auth.js';
import { useNavdataStore } from './state/navdata.js';
import { useRole } from './state/role.js';
import styles from './App.module.css';

// La multipuesto se carga al entrar: trae la parte de Firestore que escucha cambios, que el resto
// de la aplicación no usa.
const Instructor = lazy(() => import('./routes/Instructor.js').then((m) => ({ default: m.Instructor })));
const Station = lazy(() => import('./routes/Station.js').then((m) => ({ default: m.Station })));
// El backlog trae el markdown y su conversor, y solo lo abre admin.
const Backlog = lazy(() => import('./routes/Backlog.js').then((m) => ({ default: m.Backlog })));

/** `admin`: solo se muestra a esa cuenta, porque las reglas no le dejan a otra usar la pantalla. */
const LINKS = [
  { to: '/', label: 'nav.home', end: true, admin: false },
  { to: '/individual', label: 'nav.individual', end: false, admin: false },
  { to: '/instructor', label: 'nav.instructor', end: false, admin: false },
  { to: '/datos', label: 'nav.data', end: false, admin: false },
  { to: '/backlog', label: 'nav.backlog', end: false, admin: true },
] as const;

/** Rutas con la posición radar: ocupan toda la ventana bajo la cabecera, sin márgenes. */
const FULL_SCREEN = new Set(['/individual', '/instructor', '/controlador', '/pseudopiloto']);

export function App() {
  const { t } = useTranslation();
  const { user, loading, signOut } = useAuthStore();
  const { status, error, load } = useNavdataStore();
  const fullScreen = FULL_SCREEN.has(useLocation().pathname);
  const role = useRole(user?.uid ?? null);
  const admin = role.status === 'ready' && role.role === 'admin';

  useEffect(() => {
    if (user && status === 'idle') void load();
  }, [user, status, load]);

  // Sin sesión no se ve nada más. Mientras Firebase confirma si hay una guardada, nada.
  if (loading) return null;
  if (!user) return <Login />;

  // La base se trae entera una vez por sesión antes de mostrar cualquier pantalla, como en ATCsimS.
  if (status !== 'ready') {
    return (
      <div className={styles.shell}>
        <TrainingNotice />
        <main className={styles.loading}>
          {status === 'error' ? (
            <>
              <p className={styles.loadingError}>{t('loading.error')}</p>
              <p className={styles.loadingDetail}>{error}</p>
              <button type="button" className={styles.button} onClick={() => void load()}>
                {t('loading.retry')}
              </button>
            </>
          ) : (
            <p>{t('loading.navdata')}</p>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className={fullScreen ? styles.shellFull : styles.shell}>
      <TrainingNotice />
      <header className={styles.header}>
        <div className={styles.brand}>
          <img className={styles.logo} src="./logo.png" alt={t('app.logoAlt')} width={64} height={48} />
          <div>
            <h1 className={styles.title}>{t('app.name')}</h1>
            <p className={styles.subtitle}>{t('app.tagline')}</p>
          </div>
        </div>
        <nav className={styles.nav} aria-label={t('nav.label')}>
          {LINKS.filter((link) => admin || !link.admin).map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => (isActive ? styles.navLinkActive : styles.navLink)}
            >
              {t(link.label)}
            </NavLink>
          ))}
        </nav>
        <div className={styles.account}>
          <span className={styles.accountEmail}>{user.email}</span>
          <LanguageToggle />
          <button type="button" className={styles.button} onClick={() => void signOut()}>
            {t('account.signOut')}
          </button>
        </div>
      </header>

      <main className={fullScreen ? styles.mainFull : styles.main}>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/individual" element={<Individual />} />
            <Route path="/instructor" element={<Instructor />} />
            <Route path="/controlador" element={<Station role="alumno" />} />
            <Route path="/pseudopiloto" element={<Station role="pseudopiloto" />} />
            <Route path="/datos" element={<Data />} />
            <Route path="/backlog" element={<Backlog role={role} user={{ uid: user.uid, email: user.email }} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
