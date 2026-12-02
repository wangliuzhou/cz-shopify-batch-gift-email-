import {render} from 'preact';
import {useState} from 'preact/hooks';
import HomePage from './pages/HomePage.jsx';
import CustomerCheckPage from './pages/CustomerCheckPage.jsx';
import GiftCardExpiryPage from './pages/GiftCardExpiryPage.jsx';

function App() {
  const [page, setPage] = useState('home');
  if (page === 'customer-check') return <CustomerCheckPage onBack={() => setPage('home')} />;
  if (page === 'gift-card-expiry') return <GiftCardExpiryPage onBack={() => setPage('home')} />;
  return <HomePage onOpenCustomerCheck={() => setPage('customer-check')}
    onOpenGiftCardExpiry={() => setPage('gift-card-expiry')} />;
}

export default async () => {
  render(<App />, document.body);
};
