import {h} from 'preact';
import {useLocation} from 'preact-iso';
import GiftCardIssuePage from './GiftCardIssuePage.jsx';
import CustomerCheckPage from './CustomerCheckPage.jsx';
import GiftCardExpiryPage from './GiftCardExpiryPage.jsx';
import PageTabs from './PageTabs.jsx';

const tabs = [
  {label: '批量发放礼品卡', url: '/gift-cards', Panel: GiftCardIssuePage},
  {label: '客户存在检查', url: '/gift-cards?tab=customers', Panel: CustomerCheckPage},
  {label: '礼品卡有效期设置', url: '/gift-cards?tab=expiry', Panel: GiftCardExpiryPage},
];

export default function GiftCardsPage({active}) {
  const {query} = useLocation();
  const selected = tabs.find(tab => tab.url === '/gift-cards?tab=' + query.tab) ?? tabs[0];
  return <>
    {active && <PageTabs tabs={tabs} selected={selected.url} />}
    {tabs.map(tab => h(tab.Panel, {key: tab.url, active: active && tab === selected}))}
  </>;
}
