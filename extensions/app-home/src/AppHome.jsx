import {render} from 'preact';
import {useState} from 'preact/hooks';
import HomePage from './pages/HomePage.jsx';
import CustomerCheckPage from './pages/CustomerCheckPage.jsx';

function App() {
  const [page, setPage] = useState('home');
  return page === 'customer-check'
    ? <CustomerCheckPage onBack={() => setPage('home')} />
    : <HomePage onOpenCustomerCheck={() => setPage('customer-check')} />;
}

export default async () => {
  render(<App />, document.body);
};
