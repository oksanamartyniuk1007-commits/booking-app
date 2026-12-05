import AdminPage from './AdminPage';
import BookingPage from './BookingPage';
import SetupPage from './SetupPage';

// Простий роутинг без бібліотек
export default function App() {
  const path = window.location.pathname;

  const booking = path.match(/^\/b\/([a-z0-9-]+)\/?$/);
  if (booking) return <BookingPage slug={booking[1]} />;
  if (path.startsWith('/setup')) return <SetupPage />;
  if (path.startsWith('/admin')) return <AdminPage />;

  return (
    <div className="centered">
      <div>
        <h1>Онлайн-запис</h1>
        <p className="muted">
          Демо: <a href="/b/demo-dental">стоматологія</a> · <a href="/b/demo-nails">манікюр</a>
        </p>
      </div>
    </div>
  );
}
