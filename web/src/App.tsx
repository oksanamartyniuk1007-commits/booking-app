import BookingPage from './BookingPage';

// Простий роутинг без бібліотек: /b/<slug> — сторінка запису бізнесу
export default function App() {
  const path = window.location.pathname;

  const booking = path.match(/^\/b\/([a-z0-9-]+)\/?$/);
  if (booking) return <BookingPage slug={booking[1]} />;

  if (path.startsWith('/setup')) {
    return (
      <div className="centered">
        <p>🛠 Реєстрація бізнесу — незабаром.</p>
      </div>
    );
  }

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
