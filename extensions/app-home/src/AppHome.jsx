import {h, render} from 'preact';
import {LocationProvider, useLocation} from 'preact-iso';
import HomePage from './pages/HomePage.jsx';
import GiftCardIssuePage from './pages/GiftCardIssuePage.jsx';
import CustomerCheckPage from './pages/CustomerCheckPage.jsx';
import GiftCardExpiryPage from './pages/GiftCardExpiryPage.jsx';
import OrderExportPage from './pages/OrderExportPage.jsx';

const sections = [
  {path: '/gift-cards', label: '批量发放礼品卡', Page: GiftCardIssuePage},
  {path: '/customer-check', label: '检查客户名单', Page: CustomerCheckPage},
  {path: '/gift-card-expiry', label: '礼品卡有效期', Page: GiftCardExpiryPage},
  {path: '/order-export', label: '订单导出', Page: OrderExportPage},
];

function App() {
  const {path} = useLocation();
  return <>
    <s-app-nav>
      {sections.map(section => <s-link key={section.path} href={section.path}>{section.label}</s-link>)}
    </s-app-nav>
    {!sections.some(section => section.path === path) && <HomePage />}
    {/* Keep in-progress batches and form drafts available when switching sections. */}
    {sections.map(section => h(section.Page, {key: section.path, active: section.path === path}))}
  </>;
}

export default async () => {
  render(<LocationProvider><App /></LocationProvider>, document.body);
};
