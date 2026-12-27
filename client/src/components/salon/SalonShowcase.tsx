import { Link } from 'react-router-dom';

export type SalonCategory = {
  key: string;
  label: string;
  background: string;
  color: string;
  border: string;
};

export const SALON_CATEGORIES: SalonCategory[] = [
  { key: 'hair', label: 'Hair', background: '#E6F2FF', color: '#0B4F6C', border: '#B9D9EE' },
  { key: 'color', label: 'Color', background: '#FDE7EF', color: '#8A2346', border: '#F3B9CD' },
  { key: 'facial', label: 'Facial', background: '#DDF7F1', color: '#0B5D57', border: '#A9E4D9' },
  { key: 'makeup', label: 'Makeup', background: '#FFF0DC', color: '#8A4514', border: '#F3D2A8' },
];

export const BRIDAL_CATEGORY: SalonCategory = {
  key: 'bridal',
  label: 'Bridal',
  background: '#FDE7EF',
  color: '#8A2346',
  border: '#F3B9CD',
};

export function categoryForService(service = ''): SalonCategory {
  const value = service.toLowerCase();
  if (value.includes('color') || value.includes('balayage') || value.includes('highlight')) {
    return SALON_CATEGORIES[1];
  }
  if (value.includes('facial') || value.includes('glow') || value.includes('skincare')) {
    return SALON_CATEGORIES[2];
  }
  if (value.includes('makeup') || value.includes('party') || value.includes('bridal')) {
    return SALON_CATEGORIES[3];
  }
  return SALON_CATEGORIES[0];
}

function CategoryDot({ category }: { category: SalonCategory }) {
  return (
    <span
      className="salon-category-chip"
      style={{
        background: category.background,
        color: category.color,
        borderColor: category.border,
      }}
      title={`${category.label} service`}
    >
      <span className="salon-category-dot" style={{ background: category.color }} aria-hidden="true" />
      {category.label}
    </span>
  );
}

const STYLISTS = [
  {
    name: 'Ambreen',
    role: 'Hair & color',
    appointments: [
      { time: '10:00', guest: 'Ayesha', service: 'Hair', price: 'PKR 4,500', deposit: 'PKR 1,500' },
      { time: '13:20', guest: 'Zara', service: 'Color', price: 'PKR 12,000', deposit: 'PKR 3,000' },
    ],
  },
  {
    name: 'Sana',
    role: 'Facials & skincare',
    appointments: [
      { time: '09:30', guest: 'Bilal', service: 'Facial', price: 'PKR 3,500', deposit: 'PKR 1,000' },
      { time: '15:00', guest: 'Mariam', service: 'Party Makeup', price: 'PKR 8,000', deposit: 'PKR 2,000' },
    ],
  },
  {
    name: 'Hina',
    role: 'Haircuts & bridal trials',
    appointments: [
      { time: '11:00', guest: 'Imran', service: 'Haircut', price: 'PKR 2,500', deposit: 'No deposit' },
      { time: '16:30', guest: 'Sana', service: 'Bridal trial', price: 'PKR 25,000', deposit: 'PKR 5,000' },
    ],
  },
];

export function SalonShowcase() {
  return (
    <div className="salon-showcase" aria-label="Salon chair board and today preview">
      <div className="salon-showcase-panel">
        <div className="salon-board">
          <div className="salon-board-head">
            <div>
              <p className="salon-eyebrow">Today / Chair Board</p>
              <p className="salon-board-title">Glow Beauty Studio</p>
            </div>
            <div className="salon-board-meta">
              <span className="salon-date-pill">Sun 27 Dec</span>
              <span className="salon-pending-pill">2 pending deposits</span>
            </div>
          </div>

          <div className="salon-stylists">
            {STYLISTS.map((stylist) => (
              <section className="salon-stylist" key={stylist.name}>
                <header className="salon-stylist-head">
                  <span className="salon-avatar" aria-hidden="true">
                    {stylist.name.charAt(0)}
                  </span>
                  <div>
                    <strong>{stylist.name}</strong>
                    <span>{stylist.role}</span>
                  </div>
                  <span className="salon-count">{stylist.appointments.length}</span>
                </header>
                <div className="salon-blocks">
                  {stylist.appointments.map((appointment) => {
                    const category = categoryForService(appointment.service);
                    return (
                      <article
                        className="salon-appointment"
                        key={`${stylist.name}-${appointment.time}`}
                        style={{
                          background: category.background,
                          borderColor: category.border,
                          color: category.color,
                        }}
                      >
                        <div className="salon-appointment-top">
                          <span className="salon-time">{appointment.time}</span>
                          <span className="salon-deposit-pill">{appointment.deposit}</span>
                        </div>
                        <strong>{appointment.guest}</strong>
                        <p className="salon-service">{appointment.service}</p>
                        <div className="salon-amount-row">
                          <span className="salon-amount">{appointment.price}</span>
                          <CategoryDot category={category} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <div className="salon-legend" aria-label="Service category colors">
            <span>Service color</span>
            {SALON_CATEGORIES.map((category) => (
              <span key={category.key} className="salon-legend-item">
                <i style={{ background: category.color }} aria-hidden="true" />
                {category.label}
              </span>
            ))}
          </div>
        </div>

        <aside className="salon-companion" aria-label="Today's appointments companion card">
          <div className="salon-companion-head">
            <div>
              <p className="salon-eyebrow">Today</p>
              <p className="salon-companion-title">Glow Beauty Studio</p>
            </div>
            <span className="salon-pending-pill">2 pending</span>
          </div>
          <ul className="salon-today-list">
            <li>
              <span className="salon-time">10:00</span>
              <div>
                <strong>Ayesha</strong>
                <small>Hair · Sana</small>
              </div>
              <span className="salon-deposit-pill">PKR 1,500</span>
            </li>
            <li>
              <span className="salon-time">15:00</span>
              <div>
                <strong>Mariam</strong>
                <small>Party Makeup · Sana</small>
              </div>
              <span className="salon-deposit-pill">PKR 2,000</span>
            </li>
          </ul>
          <div className="salon-companion-actions">
            <a
              className="salon-companion-wa"
              href="https://wa.me/923001234567?text=Today%27s%20salon%20list%20%E2%80%94%20share%20booking%20links"
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp share
            </a>
            <Link to="/contact/salon/login" className="salon-companion-login">
              Owner login
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}