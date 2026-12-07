import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { SaleRecord, RecordStatus, OrderStatus, SystemRole, AgentIdentity, AccountStatus, MarketOrder, ProduceListing, FoodCoopMetric, NewsArticle, ForumPost, GalleryItem, isSuperAgent } from './types';
import SaleForm from './components/SaleForm';
import ProduceForm from './components/ProduceForm';
import StatCard from './components/StatCard';
import WeatherWidget from './components/WeatherWidget';
import WeatherCarousel from './components/WeatherCarousel';
import AvailableProducts from './components/AvailableProducts';
import ProductsPage from './components/ProductsPage';
import OrderModal from './components/OrderModal';
import HeroCarousel from './components/HeroCarousel';
import AuditLogTable from './components/AuditLogTable';
import CreateNewsForm from './components/CreateNewsForm';
import AboutUsCarousel from './components/AboutUsCarousel';
import AboutUsPage from './components/AboutUsPage';
import { Leaderboard } from './components/Leaderboard';
import LoginPage from './page/LoginPage';
import AdminInvite from './page/AdminInvite';
import PublicSupplierStats from './components/PublicSupplierStats';
import Forum from './components/Forum';
import FarmForms from './components/FarmForms';
import FarmDataMap from './components/FarmDataMap';
import FarmerDashboard from './components/FarmerDashboard';
import HomesteadRegistration from './components/HomesteadRegistration';
import TableBanking from './components/TableBanking';
import FoodBankingLedger from './components/FoodBankingLedger';
import CoopRanking from './components/CoopRanking';
import PhysicalVoucherGenerator from './components/PhysicalVoucherGenerator';
import OrdersDashboard from './components/OrdersDashboard';
import GalleryPortal from './components/GalleryPortal';
import ManagementReport from './components/ManagementReport';
import { AgroecologicalCropCalendar } from './components/AgroecologicalCropCalendar';
import { PROFIT_MARGIN, SYNC_POLLING_INTERVAL, TEN_PERCENT_COOPS, FOOD_COOPS, HISTORICAL_COMMISSIONS } from './constants';
import { supabase } from './services/supabaseClient';
import { analyzeSalesData } from './services/geminiService';
import { updateClusterCoordinates } from './services/weatherService';
import { 
  fetchRecords, saveRecord, deleteRecord, deleteAllRecords,
  fetchUsers, saveUser, deleteUser, deleteAllUsers,
  fetchOrders, saveOrder, deleteOrder, deleteAllOrders,
  fetchProduce, saveProduce, deleteProduce, deleteAllProduce,
  fetchForumPosts, saveNewsArticle, fetchNewsArticles,
  fetchGalleryItems, saveGalleryItem, deleteGalleryItem
} from './services/supabaseService';
import { getEnv } from './services/env';

type PortalType = 'MARKET' | 'FINANCE' | 'AUDIT' | 'BOARD' | 'SYSTEM' | 'HOME' | 'ABOUT' | 'CONTACT' | 'LOGIN' | 'NEWS' | 'INVITE' | 'FORUM' | 'WEATHER' | 'FORMS' | 'PRODUCTS' | 'FARM_DATA' | 'MY_FARM' | 'HOMESTEAD' | 'TABLE_BANKING' | 'VOUCHERS' | 'FOOD_BANK_VOUCHERS' | 'COOP_RANKING' | 'GALLERY' | 'CROP_CALENDAR';
type MarketView = 'SALES' | 'SUPPLIER';



const APP_LOGO = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Cpath fill='none' stroke='%23000000' stroke-width='30' stroke-linecap='round' stroke-linejoin='round' d='M64 96h64l48 240h256l48-176H192'/%3E%3Ccircle fill='%23dc2626' cx='208' cy='432' r='40'/%3E%3Ccircle fill='%23000000' cx='208' cy='432' r='16'/%3E%3Ccircle fill='%23dc2626' cx='384' cy='432' r='40'/%3E%3Ccircle fill='%23000000' cx='384' cy='432' r='16'/%3E%3Cpath fill='%2316a34a' d='M256 128c0-50-40-90-90-90s-60 40-40 90c20 40 60 70 130 50z'/%3E%3Cpath fill='%2322c55e' d='M256 128c0-50 40-90 90-90s60 40 40 90c-20 40-60 70-130 50z'/%3E%3Ccircle fill='%23dc2626' cx='256' cy='224' r='48'/%3E%3Cpath fill='none' stroke='%23000000' stroke-width='8' stroke-linecap='round' d='M256 176v48'/%3E%3C/svg%3E";

// Bumped version to trigger safe migration logic
const APP_VERSION = '1.2.5';

const persistence = {
  get: (key: string): string | null => {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  },
  set: (key: string, val: string) => {
    try { localStorage.setItem(key, val); } catch (e) { }
  },
  remove: (key: string) => {
    try { localStorage.removeItem(key); } catch (e) { }
  },
  clear: () => {
    try { localStorage.clear(); } catch (e) { }
  }
};

const normalizePhone = (p: string | undefined | null) => {
  let s = String(p || '').trim();
  if (s.includes('.')) s = s.split('.')[0];
  const clean = s.replace(/\D/g, '');
  return clean.length >= 9 ? clean.slice(-9) : clean;
};

// Interface for the data passed to computeHash
interface HashableRecord {
  id?: string;
  date: string;
  unitsSold: number;
  unitPrice: number;
  produceId?: string;
  orderId?: string;
  [key: string]: unknown; 
}

const computeHash = async (record: HashableRecord): Promise<string> => {
  const normalizedUnits = Number(record.unitsSold).toString();
  const normalizedPrice = Number(record.unitPrice).toString();
  
  // Integrity Check: Include produceId and orderId in the hash payload
  const pid = record.produceId || 'null';
  const oid = record.orderId || 'null';
  
  const msg = `${record.id || ''}|${record.date}|${normalizedUnits}|${normalizedPrice}|${pid}|${oid}`;
  
  const encoder = new TextEncoder();
  const data = encoder.encode(msg);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 12);
};

// Helper: Merge cloud data with local data, preserving local-only and unsynced records
const mergeData = (cloudItems: any[], localItems: any[]): any[] => {
  const cloudMap = new Map(cloudItems.map(i => [i.id, i]));
  const merged = [...cloudItems];
  
  localItems.forEach(localItem => {
    if (!cloudMap.has(localItem.id)) {
      merged.push(localItem);
    } else if (localItem.synced === false) {
      // Preserve local modifications that haven't been synced yet
      const index = merged.findIndex(i => i.id === localItem.id);
      if (index !== -1) {
        merged[index] = localItem;
      }
    } else {
      // Even if synced, preserve critical local fields if cloud dropped them due to missing schema!
      const index = merged.findIndex(i => i.id === localItem.id);
      if (index !== -1) {
        if (localItem.buyingPrice !== undefined && (!merged[index].buyingPrice || merged[index].buyingPrice === 0)) {
           merged[index].buyingPrice = localItem.buyingPrice;
        }
        if (localItem.isAggregate === true && !merged[index].isAggregate) {
           merged[index].isAggregate = localItem.isAggregate;
        }
        if (localItem.unitPrice !== undefined && merged[index].unitPrice === undefined) {
           merged[index].unitPrice = localItem.unitPrice;
        }
        if (localItem.totalAmount !== undefined && merged[index].totalAmount === undefined) {
           merged[index].totalAmount = localItem.totalAmount;
        }
        if (localItem.eventTag && !merged[index].eventTag) {
           merged[index].eventTag = localItem.eventTag;
        }
        if (localItem.deliveryFee !== undefined && merged[index].deliveryFee === undefined) {
           merged[index].deliveryFee = localItem.deliveryFee;
        }
        if (localItem.deliveryAddress && !merged[index].deliveryAddress) {
           merged[index].deliveryAddress = localItem.deliveryAddress;
        }
        if (localItem.placedByName && !merged[index].placedByName) {
           merged[index].placedByName = localItem.placedByName;
        }
        if (localItem.isDirectOrder !== undefined && merged[index].isDirectOrder === undefined) {
           merged[index].isDirectOrder = localItem.isDirectOrder;
        }
      }
    }
  });

  return merged.sort((a, b) => {
    const dateA = a.date || a.createdAt || '';
    const dateB = b.date || b.createdAt || '';
    return dateB.localeCompare(dateA);
  });
};

interface SaleFormSubmission {
  date: string;
  cropType: string;
  unitType: string;
  farmerName: string;
  farmerPhone: string;
  customerName: string;
  customerPhone: string;
  unitsSold: number;
  unitPrice: number;
  cluster: string;
  orderId?: string;
  produceId?: string;
  deliveryFee?: number;
  isAggregate?: boolean;
  coopProfit?: number;
  buyingPrice?: number;
}

// News Data Structure
const INITIAL_NEWS_ARTICLES: NewsArticle[] = [
  {
    id: 'news-005',
    category: 'Cooperative Movement',
    title: 'Rabolo Food Cooperative Market and School',
    summary: 'The Rabolo Food Cooperative is redefining how smallholder farmers and consumers connect by blending a streamlined digital ordering system with an integrated educational program.',
    content: `
      <p>The Rabolo Food Cooperative is redefining how smallholder farmers and consumers connect. By blending a streamlined digital ordering system with an integrated educational program, the cooperative is building a sustainable future.</p>
      <p>By establishing a direct link between smallholder producers and consumers, the cooperative is ensuring that fresh, local food is more accessible than ever before.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">A Direct Link to the Local Market</h4>
      <p>The heartbeat of the Rabolo initiative is its weekly market, held every Sunday. The primary objective is to "capture the local market," creating a streamlined pipeline that bypasses unnecessary intermediaries to connect the person who grows the food directly with the person who eats it.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">The Digital Market Hub: Efficiency by Design</h4>
      <p>The cooperative has recently moved away from labor-intensive manual processes toward a streamlined digital system. This shift has significantly reduced paperwork and simplified the calculation of profit margins.</p>
      <p>The market operates on a precise, order-based model to curb time wastage:</p>
      <ul class="list-disc pl-5 mb-4 space-y-2">
        <li><strong>Advance Ordering:</strong> Three days before the Sunday market, members enter their orders into the KPL digital market hub.</li>
        <li><strong>Early Logistics:</strong> This lead time allows commodities to arrive early at the market site for organized packing.</li>
        <li><strong>Committee Oversight:</strong> Two hours before the market opens, the Food Coop Committee meets to confirm all supplies and begin the physical packing of orders.</li>
        <li><strong>Pure Order Picking:</strong> Because the administrative work is done via the portal, the physical market is dedicated strictly to efficient "order picking".</li>
      </ul>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Financial Sustainability and Governance</h4>
      <p>The cooperative follows a transparent financial model guided by total sales. A 10% portion of total sales is channeled to a national treasury. This 10% is then distributed as follows:</p>
      <ul class="list-disc pl-5 mb-4 space-y-2">
        <li>60% is retained by the Rabolo Food Cooperative to fund local operations.</li>
        <li>40% remains with the national treasury.</li>
      </ul>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">The Rabolo Food Coop School</h4>
      <p>The cooperative's impact extends beyond commerce through its self-driven school. Immediately following the order-picking session, members engage in educational workshops to build the technical and leadership skills necessary for long-term success. Topics tackled include:</p>
      <ul class="list-disc pl-5 mb-4 space-y-2">
        <li><strong>Order and Supply:</strong> Managing the flow of goods.</li>
        <li><strong>Committee Roles:</strong> Understanding the leadership structure and responsibilities within the coop.</li>
        <li><strong>Digital Data Entry:</strong> Ensuring all members are proficient in using the digital portal.</li>
      </ul>
    `,
    author: 'Admin Desk',
    role: 'Coop HQ',
    date: 'Feb 28, 2026',
    image: 'https://drive.google.com/thumbnail?id=1S7iSFoE_3cujLSL25ItheSEZMwrFpM7V&sz=w1000'
  },
  {
    id: 'news-004',
    category: 'Cooperative Movement',
    title: 'The Rise of Kenya Peasant League Food Cooperatives',
    summary: 'Within the Kenya Peasant League (KPL) movement, seven functional food cooperatives are spearheading a revolution in how smallholder produce reaches the plate.',
    content: `
      <p>Within the Kenya Peasant League (KPL) movement, seven functional food cooperatives—Mulo, Mariwa, Rabolo, Kangemi, Kabarnet, Apuoyo, Sibembe, and Nyamagagana—are spearheading a revolution in how smallholder produce reaches the plate. By integrating market logistics with grassroots education, these cooperatives are reclaiming the value chain from traditional intermediaries.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Direct Links and Market Objectives</h4>
      <p>The core mission of these cooperatives is to capture local markets. Historically, smallholder farmers have lost significant portions of their income to middlemen. The KPL cooperatives eliminate these third parties, creating a direct link between the producer and the consumer. This ensures that farmers receive a fair price while consumers access fresh, high-quality commodities.</p>
      <p>Each cooperative is guided by a committee of five dedicated individuals who oversee daily operations to ensure the market remains clean, transparent, and streamlined.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">The Digital Market Hub: Efficiency Through Data</h4>
      <p>To manage the complexities of modern trade, the cooperatives have moved away from manual systems in favor of a digital portal system. This technological shift has yielded several key benefits:</p>
      <ul class="list-disc pl-5 mb-4 space-y-2">
        <li><strong>Reduced Paperwork:</strong> The digital system automates record-keeping, allowing for more time spent on community growth.</li>
        <li><strong>Profit Accuracy:</strong> The portal simplifies the calculation of the 10% profit margin on total sales.</li>
        <li><strong>Sales Agent Integration:</strong> Each cluster school has a designated sales agent responsible for ensuring all orders and supplies are entered accurately into the portal.</li>
      </ul>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">The Order-Based Model</h4>
      <p>Efficiency is maintained through a strict "order-only" format. Recognizing that food is a universal necessity, members are encouraged to place their orders three days prior to the actual market day. This window allows the cooperative to coordinate logistics, ensuring that all ordered commodities reach the market in time for efficient packing and distribution.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Strategic Pricing and Value</h4>
      <p>Setting a fair price requires a deep understanding of the broader economy. The cooperative committees actively monitor weekly market trends. By confirming prevailing prices at the farm gate, wholesale, and retail levels across both local and terrestrial markets, they can:</p>
      <ol class="list-decimal pl-5 mb-4 space-y-2">
        <li>Establish standardized pricing for all commodities.</li>
        <li>Identify and react to price fluctuations in the wider market.</li>
      </ol>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">A Self-Driven School for Sustainable Growth</h4>
      <p>The cooperative's work does not end with a sale. Following the weekly market, the cooperatives transition into self-driven schools. These educational sessions cover varying topics designed to empower members with the technical and leadership skills needed to sustain the movement.</p>
      <p>Through this blend of digital innovation, strategic pricing, and continuous learning, the KPL food cooperatives are not just selling food—they are building a resilient, farmer-led future.</p>
    `,
    author: 'Admin Desk',
    role: 'Coop HQ',
    date: 'Feb 28, 2026',
    image: 'https://drive.google.com/thumbnail?id=1s8X_bpqYlrOJ4MTIlNRzNI7BV0vRuBZG&sz=w1000'
  },
  {
    id: 'news-003',
    category: 'Sustainable Farming',
    title: 'The Kenyan Peasant League’s Composting Initiative',
    summary: 'To strengthen local food cooperatives and ensure maximum agricultural production, the KPL has launched a strategic composting initiative.',
    content: `
      <p>To strengthen local food cooperatives and ensure maximum agricultural production, the Kenyan Peasant League (KPL) has launched a strategic composting initiative. This program is designed to build soil health and increase manure production by transforming common homestead waste into valuable organic resources, ultimately driving the community toward total food sovereignty.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">A Hands-On Approach to Waste Management</h4>
      <p>The initiative is rooted in direct community engagement through homestead visits. During these visits, members undergo practical training that begins with a joint identification of the various types of waste generated within the home. Participants are then taught how this waste is currently managed and, more importantly, how it should be managed to benefit the farm.</p>
      <br/>
      <p>The core strategy revolves around systematic sorting to ensure every material is directed to its most productive use:</p>
      <ul class="list-disc pl-5 mb-4 space-y-2">
        <li><strong>Sink Composting:</strong> A dedicated "square sink" (typically 4 x 4 x 2 feet) is used for all animal remains and kitchen waste, including both raw and cooked food.</li>
        <li><strong>Open Composting:</strong> Dry leaves and other bulky leafy materials are diverted to larger open composting squares, often 10 x 10 feet, depending on the space available at the homestead.</li>
        <li><strong>Metal Recovery:</strong> Specific collection points are established for metal objects, which are later repurposed or sold to scrap dealers to generate supplemental income.</li>
        <li><strong>Plastic Management:</strong> Plastic waste is collected separately; some items are recycled for use on the farm, while others are sold as an additional source of homestead income.</li>
      </ul>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Regional Impact and Reach</h4>
      <p>This initiative was successfully rolled out across the Southwestern region, specifically targeting four key food cooperative clusters:</p>
      <ul class="list-disc pl-5 mb-4">
        <li>Rabolo</li>
        <li>Mulo</li>
        <li>Mariwa</li>
        <li>Nyamagagana</li>
      </ul>
      <p>In total, 20 homesteads across these clusters were selected to lead the way in these improved waste management and soil-building practices. By turning "waste" into wealth, the KPL is ensuring that the foundation of their food system—the soil—remains fertile and productive for generations to come.</p>
    `,
    author: 'Admin Desk',
    role: 'Coop HQ',
    date: 'Feb 27, 2026',
    image: 'https://drive.google.com/thumbnail?id=1UD0M5Nh1BnsKiiTmbtq3S3WGC77AILrP&sz=w1000'
  },
  {
    id: 'news-001',
    category: 'Sustainable Farming',
    title: 'Organic Fertilizer Training: Mulo & Rabolo',
    summary: 'Specialists led by Director David Otieno and Manager Clifford Ochieng are touring clusters to educate farmers on organic fertilizer. Mulo visited, Rabolo next.',
    content: `
      <p>Trained specialists from the KPL Food Coop are currently touring all clusters to educate farmers on the preparation and application of organic fertilizer. This initiative aims to reduce input costs and improve soil health across the cooperative.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Mulo Food Coop Covered</h4>
      <p>We have successfully covered the <strong>Mulo Food Coop</strong>, which was the first stop on this educational tour. Farmers in Mulo participated actively and have started implementing organic compost techniques.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Next Stop: Rabolo Food Coop</h4>
      <p>The next visit, scheduled for next week, will be to the <strong>Rabolo Food Coop in Ranen</strong>. Farmers in this region are encouraged to attend to learn vital organic farming skills.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Leadership Support</h4>
      <p>The training team is led by the <strong>Director of Food Coop, David Otieno</strong>, and <strong>Manager Clifford Ochieng</strong>, demonstrating the cooperative's commitment to hands-on support for our farming community.</p>
    `,
    author: 'Admin Desk',
    role: 'Coop HQ',
    date: 'Feb 12, 2026',
    // Image updated: Heap of dry leaves/organic waste for compost
    image: 'https://images.unsplash.com/photo-1508500207392-7efc9076e0d3?auto=format&fit=crop&q=80&w=1000'
  },
  {
    id: 'news-002',
    category: 'Digital Innovation',
    title: 'Digital Department & Platform Launch',
    summary: 'Barack James, Head of Digital Innovations, tours the 7 clusters to unveil the new sales platform launching Feb 17th and the upcoming weather portal.',
    content: `
      <p>We are excited to announce the establishment of the <strong>Digital Innovation Department</strong>, headed by <strong>Barack James</strong>. This department is pivotal in modernizing our cooperative's operations.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Food Coop Tour & Platform Launch</h4>
      <p>Barack James is currently visiting all 7 clusters to introduce the new <strong>Food Coop Digital Platform</strong>. This state-of-the-art system is expected to be fully functional and live by <strong>February 17th</strong>. It will streamline operations, improve record-keeping transparency, and facilitate faster transactions.</p>
      <br/>
      <h4 class="text-lg font-bold text-black mb-2">Upcoming: Local Weather Portal</h4>
      <p>In addition to the sales platform, the Digital Innovations Department is tasked with developing a <strong>Local Weather Portal</strong>. This tool will provide hyper-local climate data to assist farmers in planning their production cycles effectively.</p>
    `,
    author: 'Barack James',
    role: 'Head of Digital Innovations',
    date: 'Feb 12, 2026',
    image: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&q=80&w=1000'
  }
];

const MOCK_MISSING_RECORDS: SaleRecord[] = [
  {
    id: 'mock-missing-1',
    date: '2026-01-31',
    cropType: 'Tomatoes',
    unitType: 'Box',
    farmerName: 'Food Coop',
    farmerPhone: 'COOP-INTERNAL',
    customerName: 'John Nyarienga',
    customerPhone: '0115371350',
    unitsSold: 2,
    unitPrice: 100,
    totalSale: 200,
    coopProfit: 20,
    status: RecordStatus.DRAFT,
    signature: '',
    createdAt: '2026-01-31T10:00:00.000Z',
    agentPhone: '0700043146',
    agentName: 'Melanie Atieno',
    cluster: 'Kangemi'
  },
  {
    id: 'mock-missing-2',
    date: '2026-01-31',
    cropType: 'Tomatoes',
    unitType: 'Box',
    farmerName: 'Food Coop',
    farmerPhone: 'COOP-INTERNAL',
    customerName: 'Judith Awori',
    customerPhone: '0799727980',
    unitsSold: 2,
    unitPrice: 100,
    totalSale: 200,
    coopProfit: 20,
    status: RecordStatus.DRAFT,
    signature: '',
    createdAt: '2026-01-31T10:05:00.000Z',
    agentPhone: '0700043146',
    agentName: 'Melanie Atieno',
    cluster: 'Kangemi'
  },
  {
    id: 'mock-missing-3',
    date: '2026-01-31',
    cropType: 'Onions',
    unitType: 'Bag',
    farmerName: 'Food coop',
    farmerPhone: '0759630461',
    customerName: 'Judith Awori',
    customerPhone: '0799727980',
    unitsSold: 1,
    unitPrice: 22,
    totalSale: 22,
    coopProfit: 2.2,
    status: RecordStatus.DRAFT,
    signature: '',
    createdAt: '2026-01-31T10:10:00.000Z',
    agentPhone: '0700043146',
    agentName: 'Melanie Atieno',
    cluster: 'Kangemi'
  },
  {
    id: 'mock-missing-4',
    date: '2026-01-31',
    cropType: 'Onions',
    unitType: 'Bag',
    farmerName: 'Food coop',
    farmerPhone: '0759630461',
    customerName: 'Catherine',
    customerPhone: '0717826150',
    unitsSold: 1,
    unitPrice: 22,
    totalSale: 22,
    coopProfit: 2.2,
    status: RecordStatus.DRAFT,
    signature: '',
    createdAt: '2026-01-31T10:15:00.000Z',
    agentPhone: '0700043146',
    agentName: 'Melanie Atieno',
    cluster: 'Kangemi'
  },
  {
    id: 'mock-missing-5',
    date: '2026-01-30',
    cropType: 'Fish',
    unitType: 'Piece',
    farmerName: 'Susan Owiti',
    farmerPhone: '0705518192',
    customerName: 'Imaculate awino',
    customerPhone: '0712153732',
    unitsSold: 1,
    unitPrice: 330,
    totalSale: 330,
    coopProfit: 33,
    status: RecordStatus.DRAFT,
    signature: '',
    createdAt: '2026-01-30T10:00:00.000Z',
    agentPhone: '0700043146',
    agentName: 'Melanie Atieno',
    cluster: 'Kangemi'
  },
  {
    id: 'mock-missing-6',
    date: '2026-01-30',
    cropType: 'Tomatoes (nyanya)',
    unitType: 'Bag',
    farmerName: 'Food Coop',
    farmerPhone: 'COOP-INTERNAL',
    customerName: 'Susan owiti',
    customerPhone: '0705518192',
    unitsSold: 1,
    unitPrice: 100,
    totalSale: 100,
    coopProfit: 10,
    status: RecordStatus.DRAFT,
    signature: '',
    createdAt: '2026-01-30T10:05:00.000Z',
    agentPhone: '0700043146',
    agentName: 'Melanie Atieno',
    cluster: 'Kangemi'
  }
];

const isJulyOnwards = (dateStr: string) => {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return false;
  return d >= new Date('2026-07-01T00:00:00Z');
};

interface FoodBankContributor {
  id: string;
  name: string;
  phone: string;
  totalContribution: number;
  currentVoucherLimit: number;
  currentBalance: number;
  outstandingLoan: number;
}

const FoodBankVouchers: React.FC = () => {
  const [contributors, setContributors] = useState<FoodBankContributor[]>([]);
  const [loading, setLoading] = useState(true);
  const [rawText, setRawText] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [selectedContributor, setSelectedContributor] = useState<FoodBankContributor | null>(null);
  const [transactMode, setTransactMode] = useState<'USE' | 'REPAY' | null>(null);
  const [amount, setAmount] = useState<number | ''>('');
  const [smsSending, setSmsSending] = useState(false);
  const [smsResult, setSmsResult] = useState('');

  useEffect(() => {
    fetchContributors();
  }, []);

  const fetchContributors = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('pages')
        .select('id, content')
        .eq('title', 'FoodBankVouchers_v1');
        
      if (error) throw error;
      
      if (data && data.length > 0) {
        let parsed = typeof data[0].content === 'string' ? JSON.parse(data[0].content) : data[0].content;
        setContributors(parsed.list || []);
      }
    } catch (err) {
      console.error('Error fetching contributors:', err);
    }
    setLoading(false);
  };

  const saveContributors = async (newList: FoodBankContributor[]) => {
    try {
      const { data: existing } = await supabase
        .from('pages')
        .select('id')
        .eq('title', 'FoodBankVouchers_v1');
        
      if (existing && existing.length > 0) {
        await supabase.from('pages').update({ content: { list: newList } }).eq('id', existing[0].id);
      } else {
        await supabase.from('pages').insert([{ title: 'FoodBankVouchers_v1', content: { list: newList } }]);
      }
      setContributors(newList);
    } catch (err) {
      console.error('Error saving contributors:', err);
    }
  };

  const handleProcessRawText = () => {
    const lines = rawText.split('\n');
    const newContributors: FoodBankContributor[] = [];
    
    lines.forEach(line => {
      const parts = line.split(',').map(s => s.trim());
      if (parts.length >= 3) {
        const name = parts[0];
        const phone = parts[1];
        const contribution = parseInt(parts[2].replace(/[^0-9]/g, '')) || 0;
        const initialVoucher = contribution * 0.5;
        
        newContributors.push({
          id: Math.random().toString(36).substr(2, 9),
          name,
          phone,
          totalContribution: contribution,
          currentVoucherLimit: initialVoucher,
          currentBalance: initialVoucher,
          outstandingLoan: 0
        });
      }
    });
    
    if (newContributors.length > 0) {
      const merged = [...contributors, ...newContributors];
      saveContributors(merged);
      setRawText('');
      setIsUploading(false);
    }
  };

  const handleTransaction = () => {
    if (!selectedContributor || !amount || typeof amount !== 'number') return;
    
    const updatedList = contributors.map(c => {
      if (c.id === selectedContributor.id) {
        let updated = { ...c };
        if (transactMode === 'USE') {
          if (amount > updated.currentBalance) {
            alert('Amount exceeds available balance!');
            return c;
          }
          updated.currentBalance -= amount;
          updated.outstandingLoan += amount * 1.10;
        } else if (transactMode === 'REPAY') {
          if (amount >= updated.outstandingLoan) {
              updated.outstandingLoan = 0;
              updated.currentVoucherLimit += amount; 
              updated.currentBalance = updated.currentVoucherLimit; 
          } else {
              updated.outstandingLoan -= amount;
              updated.currentVoucherLimit += amount; 
              updated.currentBalance += amount;
          }
        }
        return updated;
      }
      return c;
    });
    
    saveContributors(updatedList);
    setTransactMode(null);
    setAmount('');
  };

  const sendSMS = async () => {
    setSmsSending(true);
    setSmsResult('');
    try {
      let successCount = 0;
      for (const c of contributors) {
        if (!c.phone) continue;
        const msg = `Hello ${c.name}, your total food bank contribution is Ksh ${c.totalContribution}. Your available voucher value is Ksh ${c.currentBalance}. You can use this at the food coop market.`;
        
        await fetch('/api/sms/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phoneNumbers: [c.phone], message: msg })
        });
        successCount++;
      }
      setSmsResult(`Successfully sent SMS to ${successCount} contributors.`);
    } catch (err: any) {
      setSmsResult(`Error sending SMS: ${err.message}`);
    }
    setSmsSending(false);
  };

  return (
    <div className="p-8 space-y-8 animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row justify-between md:items-end gap-6 bg-white/50 backdrop-blur-md p-8 rounded-[2rem] border border-slate-200">
        <div>
          <h2 className="text-3xl font-black text-slate-800 tracking-tight">Men's Food Bank Vouchers</h2>
          <p className="text-slate-500 mt-2 text-lg">Manage contributions, issue vouchers, and track 10% interest repayments.</p>
        </div>
        <div className="flex flex-wrap gap-4">
          <button onClick={() => setIsUploading(!isUploading)} className="px-6 py-3 bg-white border-2 border-slate-200 hover:border-black rounded-full font-bold text-slate-700 flex items-center gap-2 transition-all">
            <i className="fas fa-plus"></i> Add Contributors
          </button>
          <button onClick={sendSMS} disabled={smsSending} className="px-6 py-3 bg-black hover:bg-slate-800 text-white rounded-full font-bold flex items-center gap-2 transition-all shadow-lg shadow-black/20 disabled:opacity-50">
            {smsSending ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-comment-dots"></i>} 
            {smsSending ? 'Sending SMS...' : 'Send SMS Blast'}
          </button>
        </div>
      </div>

      {smsResult && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl font-medium">
          {smsResult}
        </div>
      )}

      {isUploading && (
        <div className="bg-white p-8 rounded-[2rem] border border-slate-200 shadow-sm space-y-4">
          <h3 className="font-bold text-lg text-slate-800">Paste Contributor List</h3>
          <p className="text-sm text-slate-500">Format: Name, Phone Number, Total Contribution (e.g., John Doe, +254712345678, 1800)</p>
          <textarea
            value={rawText}
            onChange={e => setRawText(e.target.value)}
            className="w-full h-40 p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-black outline-none font-mono text-sm"
            placeholder="John Doe, +254712345678, 1800&#10;Peter Kamau, 0722000000, 1500"
          />
          <button onClick={handleProcessRawText} className="px-8 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-full font-bold transition-all shadow-lg shadow-emerald-500/30">
            Process List
          </button>
        </div>
      )}

      <div className="bg-white rounded-[2rem] border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 font-medium">Loading contributors...</div>
        ) : contributors.length === 0 ? (
          <div className="p-12 text-center text-slate-400 font-medium">No contributors added yet. Click 'Add Contributors' to start.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-200 text-slate-500 text-xs uppercase tracking-widest">
                  <th className="p-6 font-bold">Name & Contact</th>
                  <th className="p-6 font-bold">Total Contribution</th>
                  <th className="p-6 font-bold">Voucher Limit</th>
                  <th className="p-6 font-bold text-emerald-600">Available Balance</th>
                  <th className="p-6 font-bold text-rose-600">Outstanding Loan (10% incl)</th>
                  <th className="p-6 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contributors.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-6">
                      <div className="font-bold text-slate-800">{c.name}</div>
                      <div className="text-sm text-slate-400">{c.phone}</div>
                    </td>
                    <td className="p-6 font-medium text-slate-600">Ksh {c.totalContribution}</td>
                    <td className="p-6 font-medium text-slate-800">Ksh {c.currentVoucherLimit}</td>
                    <td className="p-6 font-bold text-emerald-600">Ksh {c.currentBalance}</td>
                    <td className="p-6 font-bold text-rose-600">Ksh {c.outstandingLoan}</td>
                    <td className="p-6 text-right space-x-2">
                      <button 
                        onClick={() => { setSelectedContributor(c); setTransactMode('USE'); }}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-full text-sm font-bold transition-colors disabled:opacity-40"
                        disabled={c.currentBalance <= 0}
                      >
                        Use Voucher
                      </button>
                      <button 
                        onClick={() => { setSelectedContributor(c); setTransactMode('REPAY'); }}
                        className="px-4 py-2 bg-black hover:bg-slate-800 text-white rounded-full text-sm font-bold transition-colors shadow-sm disabled:opacity-40"
                        disabled={c.outstandingLoan <= 0}
                      >
                        Repay
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {transactMode && selectedContributor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[2.5rem] p-8 w-full max-w-md shadow-2xl relative">
            <button onClick={() => setTransactMode(null)} className="absolute top-6 right-6 text-slate-400 hover:text-black">
              <i className="fas fa-times text-xl"></i>
            </button>
            <h3 className="text-2xl font-black mb-2 text-slate-800">
              {transactMode === 'USE' ? 'Use Voucher' : 'Log Repayment'}
            </h3>
            <p className="text-slate-500 mb-6">
              {transactMode === 'USE' 
                ? `Available Balance: Ksh ${selectedContributor.currentBalance}`
                : `Outstanding Loan: Ksh ${selectedContributor.outstandingLoan}`
              }
            </p>
            
            <div className="space-y-4 mb-8">
              <label className="block text-sm font-bold text-slate-700 uppercase tracking-wider">Amount (Ksh)</label>
              <input 
                type="number" 
                value={amount}
                onChange={e => setAmount(Number(e.target.value))}
                className="w-full px-6 py-4 bg-slate-50 border-2 border-slate-200 rounded-2xl text-lg font-bold outline-none focus:border-black focus:ring-4 focus:ring-black/5"
                placeholder="0.00"
              />
              {transactMode === 'USE' && typeof amount === 'number' && amount > 0 && (
                <div className="p-4 bg-rose-50 text-rose-800 rounded-2xl text-sm font-medium">
                  Repayment amount due (incl. 10% interest): <strong>Ksh {(amount * 1.10).toFixed(0)}</strong>
                </div>
              )}
            </div>

            <button onClick={handleTransaction} className="w-full py-4 bg-black hover:bg-slate-800 text-white rounded-full font-bold transition-colors shadow-lg shadow-black/20 text-lg">
              Confirm Transaction
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const App: React.FC = () => {
  const [records, setRecords] = useState<SaleRecord[]>(() => {
    const saved = persistence.get('food_coop_data');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
        return [];
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const PURGED_ORDER_IDS = new Set([
    'cop31-ord-1794910356182-79FQ',
    'cop31-ord-1794973949497-SWKG'
  ]);

  const isValidCop31OrFutureOrder = (o: MarketOrder): boolean => {
    if (!o || !o.date || PURGED_ORDER_IDS.has(o.id)) return false;
    const d = new Date(o.date);
    if (isNaN(d.getTime())) return false;
    let nairobiDate = '';
    try {
      nairobiDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi' }).format(d);
    } catch {
      nairobiDate = d.toISOString().slice(0, 10);
    }
    if (nairobiDate > '2026-11-21') return true;
    const isCop31 =
      o.eventTag === 'COUNTER_COP_31' ||
      Boolean(o.id?.startsWith('cop31-')) ||
      Boolean(o.deliveryAddress?.toLowerCase().includes('counter cop 31'));
    return isCop31 && nairobiDate >= '2026-11-17' && nairobiDate <= '2026-11-21';
  };

  const [marketOrders, setMarketOrders] = useState<MarketOrder[]>(() => {
    const saved = persistence.get('food_coop_orders');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter(isValidCop31OrFutureOrder);
          if (filtered.length !== parsed.length) {
            persistence.set('food_coop_orders', JSON.stringify(filtered));
          }
          return filtered;
        }
      } catch (e) { return []; }
    }
    return [];
  });

  const [produceListings, setProduceListings] = useState<ProduceListing[]>(() => {
    const saved = persistence.get('food_coop_produce');
    if (saved) {
      try { return Array.isArray(JSON.parse(saved)) ? JSON.parse(saved) : []; } catch (e) { return []; }
    }
    return [];
  });

  const [forumPosts, setForumPosts] = useState<ForumPost[]>(() => {
    const saved = persistence.get('food_coop_forum_posts');
    if (saved) {
      try { return Array.isArray(JSON.parse(saved)) ? JSON.parse(saved) : []; } catch (e) { return []; }
    }
    return [];
  });

  const [lastReadForumPost, setLastReadForumPost] = useState<string>(() => {
    return persistence.get('last_read_forum_post') || '';
  });

  const [deletedProduceIds, setDeletedProduceIds] = useState<string[]>(() => {
    const saved = persistence.get('deleted_produce_blacklist');
    return saved ? JSON.parse(saved) : [];
  });

  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>(() => {
    const saved = persistence.get('food_coop_news');
    if (saved) {
      try { return Array.isArray(JSON.parse(saved)) ? JSON.parse(saved) : INITIAL_NEWS_ARTICLES; } catch (e) { return INITIAL_NEWS_ARTICLES; }
    }
    return INITIAL_NEWS_ARTICLES;
  });

  const [users, setUsers] = useState<AgentIdentity[]>([]);
  const [customFoodCoops, setCustomFoodCoops] = useState<string[]>([]);
  const [customCoordinates, setCustomCoordinates] = useState<Record<string, { lat: number; lng: number }>>({});
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>(() => {
    const saved = persistence.get('food_coop_gallery');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  });
  const [farmFormsData, setFarmFormsData] = useState<any[]>(() => {
    const saved = persistence.get('kpl_farm_forms_cache');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  });
  const [addCoopStatus, setAddCoopStatus] = useState<{ status: 'idle' | 'loading' | 'success' | 'error' | 'warning', message?: string }>({ status: 'idle' });

  const loadFarmRecords = useCallback(async () => {
    try {
      // Fetch all three sources in parallel instead of sequentially (3x faster)
      const [baselinesRes, logsRes, pageFormsRes] = await Promise.allSettled([
        supabase.from('farm_baselines').select('*'),
        supabase.from('farm_activity_logs').select('*'),
        supabase.from('pages').select('*')
      ]);

      const baselines = baselinesRes.status === 'fulfilled' ? baselinesRes.value.data : null;
      const logs = logsRes.status === 'fulfilled' ? logsRes.value.data : null;
      const pageForms = pageFormsRes.status === 'fulfilled' ? pageFormsRes.value.data : null;

      const allFarmRecords: any[] = [];
      const seenIds = new Set<string>();

      if (pageForms) {
        pageForms.forEach(p => {
          if (p.id?.startsWith('system_') || p.id?.startsWith('gallery_item_')) return;
          let parsedContent: any = null;
          if (typeof p.content === 'object' && p.content !== null) {
            parsedContent = p.content;
          } else if (typeof p.content === 'string') {
            const trimmed = p.content.trim();
            if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
              try {
                parsedContent = JSON.parse(trimmed);
              } catch (e) {
                // Not valid JSON
              }
            }
          }

          if (!parsedContent || typeof parsedContent !== 'object' || parsedContent.type === 'gallery_item') return;

          let inferredType = parsedContent.formType || parsedContent.type;
          if (!inferredType) {
            const lowerTitle = (p.title || '').toLowerCase();
            if (lowerTitle.includes('solidarity')) {
              inferredType = 'solidarity';
            } else if (lowerTitle.includes('youth') || lowerTitle.includes('assessment')) {
              inferredType = 'youth_assessment';
            } else if (lowerTitle.includes('weekly')) {
              inferredType = 'weekly';
            }
          }

          const recordId = p.id;
          if (!seenIds.has(recordId)) {
            seenIds.add(recordId);
            allFarmRecords.push({
              ...parsedContent,
              id: recordId,
              dbRowId: p.id,
              formType: inferredType || 'solidarity',
              farmerPhone: parsedContent.farmerPhone || parsedContent.homesteadContact || parsedContent.productionOfficerContact || parsedContent.agentPhone || '',
              farmId: p.id,
              submittedAt: parsedContent.submittedAt || parsedContent.date || p.created_at || p.updated_at,
              fromPages: true
            });
          }
        });
      }

      if (baselines) {
        baselines.forEach(b => {
          if (!seenIds.has(b.id)) {
            seenIds.add(b.id);
            allFarmRecords.push({
              ...b,
              id: b.id,
              farmerPhone: b.farmer_phone,
              farmerName: b.farmer_name,
              farmName: b.farm_name,
              formType: 'homestead',
              submittedAt: b.verified_at || b.created_at,
              agentCluster: b.cluster,
              location: { lat: b.latitude, lng: b.longitude },
              gpsVerified: true
            });
          }
        });
      }

      if (logs) {
        logs.forEach(l => {
          if (!seenIds.has(l.id)) {
            seenIds.add(l.id);
            const dataObj = typeof l.data === 'string' ? JSON.parse(l.data) : (l.data || {});
            allFarmRecords.push({
              ...dataObj,
              id: l.id,
              formType: l.form_type || dataObj.formType,
              farmerPhone: l.farmer_phone || dataObj.homesteadContact,
              farmId: l.farm_id,
              submittedAt: dataObj.submittedAt || l.submitted_at || l.created_at
            });
          }
        });
      }

      const sorted = allFarmRecords.sort((a, b) => {
        const timeA = new Date(a.submittedAt || a.date || 0).getTime();
        const timeB = new Date(b.submittedAt || b.date || 0).getTime();
        return timeB - timeA;
      });
      setFarmFormsData(sorted);
      persistence.set('kpl_farm_forms_cache', JSON.stringify(sorted.slice(0, 300)));
    } catch (e) {
      console.error("Failed to fetch farm forms manually:", e);
    }
  }, []);

  // Optimistic instant update when a solidarity or farm activity form is submitted
  const handleFarmFormSubmitted = useCallback((newRecord?: any) => {
    lastLocalWriteRef.current = Date.now();
    if (newRecord && newRecord.id) {
      setFarmFormsData(prev => {
        const updated = [newRecord, ...prev.filter(item => item.id !== newRecord.id)];
        persistence.set('kpl_farm_forms_cache', JSON.stringify(updated.slice(0, 300)));
        return updated;
      });
    } else {
      void loadFarmRecords();
    }
  }, [loadFarmRecords]);

  useEffect(() => {
    const fetchCustomData = async () => {
      const { data: coopsData } = await supabase.from('pages').select('content').eq('id', 'system_food_coops').single();
      if (coopsData && coopsData.content) {
        try {
          setCustomFoodCoops(JSON.parse(coopsData.content));
        } catch (e) {}
      }
      const { data: coordsData } = await supabase.from('pages').select('content').eq('id', 'system_food_coop_coords').single();
      if (coordsData && coordsData.content) {
        try {
          const parsed = JSON.parse(coordsData.content);
          setCustomCoordinates(parsed);
          updateClusterCoordinates(parsed);
        } catch (e) {}
      }
      
      await loadFarmRecords();
    };
    fetchCustomData();
  }, [loadFarmRecords]);

  const [agentIdentity, setAgentIdentity] = useState<AgentIdentity | null>(() => {
    const saved = persistence.get('agent_session');
    return saved ? JSON.parse(saved) : null;
  });

  const combinedUsers = useMemo(() => {
    const allUsers = [...users];
    const existingPhones = new Set(users.map(u => normalizePhone(u.phone)));

    records.forEach(r => {
      const phone = normalizePhone(r.farmerPhone);
      if (phone && !existingPhones.has(phone)) {
        existingPhones.add(phone);
        allUsers.push({
          id: `supplier-${phone}`,
          name: r.farmerName || 'Unknown Supplier',
          phone: r.farmerPhone,
          role: SystemRole.SUPPLIER,
          cluster: r.cluster,
          status: 'ACTIVE',
          createdAt: r.createdAt || r.date,
        } as AgentIdentity);
      }
    });

    produceListings.forEach(p => {
      const phone = normalizePhone(p.supplierPhone);
      if (phone && !existingPhones.has(phone)) {
        existingPhones.add(phone);
        allUsers.push({
          id: `supplier-${phone}`,
          name: p.supplierName || 'Unknown Supplier',
          phone: p.supplierPhone,
          role: SystemRole.SUPPLIER,
          cluster: p.cluster,
          status: 'ACTIVE',
          createdAt: p.date,
        } as AgentIdentity);
      }
    });

    return allUsers;
  }, [users, records, produceListings]);
  
  const [currentPortal, setCurrentPortal] = useState<PortalType>(() => {
    let path = window.location.pathname.split('/')[1] || '';
    if (!path) return 'HOME';
    path = path.toUpperCase();
    const validPortals: PortalType[] = ['MARKET', 'FINANCE', 'AUDIT', 'BOARD', 'SYSTEM', 'HOME', 'ABOUT', 'CONTACT', 'LOGIN', 'NEWS', 'INVITE', 'FORUM', 'WEATHER', 'PRODUCTS', 'FORMS', 'FARM_DATA', 'MY_FARM', 'HOMESTEAD', 'TABLE_BANKING', 'VOUCHERS', 'FOOD_BANK_VOUCHERS', 'COOP_RANKING', 'GALLERY'];
    return validPortals.includes(path as PortalType) ? (path as PortalType) : 'HOME';
  });

  useEffect(() => {
    const handlePopState = () => {
      let path = window.location.pathname.split('/')[1] || '';
      if (!path) {
        setCurrentPortal('HOME');
        return;
      }
      path = path.toUpperCase();
      const validPortals: PortalType[] = ['MARKET', 'FINANCE', 'AUDIT', 'BOARD', 'SYSTEM', 'HOME', 'ABOUT', 'CONTACT', 'LOGIN', 'NEWS', 'INVITE', 'FORUM', 'WEATHER', 'PRODUCTS', 'FORMS', 'FARM_DATA', 'MY_FARM', 'HOMESTEAD', 'TABLE_BANKING', 'VOUCHERS', 'FOOD_BANK_VOUCHERS', 'COOP_RANKING', 'GALLERY'];
      if (validPortals.includes(path as PortalType)) {
        setCurrentPortal(path as PortalType);
      } else {
        setCurrentPortal('HOME');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    let newSearch = window.location.search;
    
    // Clean up registration query params if we are no longer on the login page
    if (currentPortal !== 'LOGIN' && newSearch.includes('mode=register')) {
      newSearch = '';
    }

    const expectedPath = currentPortal === 'HOME' ? '/' : `/${currentPortal.toLowerCase()}`;
    
    if (window.location.pathname !== expectedPath || window.location.search !== newSearch) {
      window.history.pushState(null, '', expectedPath + newSearch);
    }
  }, [currentPortal]);

  useEffect(() => {
    if (currentPortal === 'FORUM' && forumPosts.length > 0) {
      const latestPostId = forumPosts[0].id;
      if (latestPostId !== lastReadForumPost) {
        setLastReadForumPost(latestPostId);
        persistence.set('last_read_forum_post', latestPostId);
      }
    }
  }, [currentPortal, forumPosts, lastReadForumPost]);

  useEffect(() => {
    const hasSeededMissingOrders = persistence.get('seeded_missing_orders_v3');
    if (!hasSeededMissingOrders) {
      setRecords(prev => {
        const newRecords = [...MOCK_MISSING_RECORDS, ...prev.filter(r => !r.id.startsWith('mock-missing-'))];
        persistence.set('food_coop_data', JSON.stringify(newRecords));
        return newRecords;
      });
      persistence.set('seeded_missing_orders_v3', 'true');
    }
  }, []);

  const [marketView, setMarketView] = useState<MarketView>(() => {
    const saved = persistence.get('agent_session');
    if (saved) {
      const agent = JSON.parse(saved);
      return agent.role === SystemRole.SUPPLIER ? 'SUPPLIER' : 'SALES';
    }
    return 'SALES';
  });

  const [showPublicSupplierStats, setShowPublicSupplierStats] = useState(false);
  const [viewingNewsArticle, setViewingNewsArticle] = useState<NewsArticle | null>(null);
  const [isCreatingNews, setIsCreatingNews] = useState(false);
  const [editingNewsArticle, setEditingNewsArticle] = useState<NewsArticle | null>(null);

  useEffect(() => {
    const checkArticleInUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const articleId = params.get('article');
      if (articleId && newsArticles.length > 0) {
        const article = newsArticles.find(a => a.id === articleId);
        if (article) {
          setViewingNewsArticle(article);
        }
      } else {
        setViewingNewsArticle(null);
      }
    };

    // Check on mount and when newsArticles change
    checkArticleInUrl();

    // Also check on popstate
    window.addEventListener('popstate', checkArticleInUrl);
    return () => window.removeEventListener('popstate', checkArticleInUrl);
  }, [newsArticles]);

  const handleOpenNews = (article: NewsArticle) => {
    window.history.pushState(null, '', `/news?article=${article.id}`);
    setViewingNewsArticle(article);
  };

  const handleCloseNews = () => {
    window.history.pushState(null, '', `/news`);
    setViewingNewsArticle(null);
  };

  const handleShareNews = (article: NewsArticle) => {
    const url = `${window.location.origin}/news?article=${article.id}`;
    navigator.clipboard.writeText(url);
    alert('Link copied to clipboard!');
  };
  
  // Connectivity & Sync State
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const syncLock = useRef(false);
  const isCloudLoadingRef = useRef(false);
  const lastLocalWriteRef = useRef<number>(0);
  const realtimeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const hasSyncedLegacyData = useRef(false);

  const [fulfillmentData, setFulfillmentData] = useState<Partial<SaleFormSubmission> | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isMarketMenuOpen, setIsMarketMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [orderingProduct, setOrderingProduct] = useState<ProduceListing | null>(null);
  const [isCustomOrderModalOpen, setIsCustomOrderModalOpen] = useState(false);
  const [customOrderPrefill, setCustomOrderPrefill] = useState<{ cluster?: string; cropType?: string } | undefined>(undefined);

  const navigateHome = () => {
    setCurrentPortal('HOME');
    setIsMarketMenuOpen(false);
    setIsMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToPortal = (portal: PortalType) => {
    setCurrentPortal(portal);
    setIsMarketMenuOpen(false);
    setIsMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOrderNow = (product: ProduceListing, targetCoop?: string) => {
    if (!agentIdentity) {
      alert("Please login to place an order or log a customer order.");
      setCurrentPortal('LOGIN');
      return;
    }

    setIsCustomOrderModalOpen(false);
    setCustomOrderPrefill(targetCoop && targetCoop !== 'ALL' ? { cluster: targetCoop } : undefined);
    setOrderingProduct(product);
  };

  const handleOrderCustom = (prefill?: { cluster?: string; cropType?: string }) => {
    if (!agentIdentity) {
      alert("Please login to place an order or log a customer order.");
      setCurrentPortal('LOGIN');
      return;
    }

    setOrderingProduct(null);
    setCustomOrderPrefill(prefill);
    setIsCustomOrderModalOpen(true);
  };

  const handleCreateDirectOrder = async (order: MarketOrder) => {
    lastLocalWriteRef.current = Date.now();
    // 1. Optimistic instant UI & local cache update (< 10ms)
    setMarketOrders(prev => {
      const updated = [order, ...prev];
      persistence.set('food_coop_orders', JSON.stringify(updated));
      return updated;
    });

    // 2. Non-blocking background cloud save
    if (navigator.onLine) {
      saveOrder(order)
        .then((success) => {
          if (success) {
            setMarketOrders(prev => {
              const updated = prev.map(o => o.id === order.id ? { ...o, synced: true } : o);
              persistence.set('food_coop_orders', JSON.stringify(updated));
              return updated;
            });
          }
        })
        .catch(err => console.error("Background order save failed:", err));
    }
  };

  const handleSaveGalleryItem = async (item: GalleryItem) => {
    if (!agentIdentity || agentIdentity.role === SystemRole.CUSTOMER) return;
    lastLocalWriteRef.current = Date.now();
    setGalleryItems(prev => {
      const exists = prev.some(g => g.id === item.id);
      const updated = exists
        ? prev.map(g => g.id === item.id ? item : g)
        : [item, ...prev];
      persistence.set('food_coop_gallery', JSON.stringify(updated));
      return updated;
    });

    if (navigator.onLine) {
      const ok = await saveGalleryItem(item);
      if (ok) {
        setGalleryItems(prev => {
          const syncedList = prev.map(g => g.id === item.id ? { ...g, synced: true } : g);
          persistence.set('food_coop_gallery', JSON.stringify(syncedList));
          return syncedList;
        });
      }
    }
  };

  const handleDeleteGalleryItem = async (id: string) => {
    if (!agentIdentity || agentIdentity.role === SystemRole.CUSTOMER) return;
    lastLocalWriteRef.current = Date.now();
    setGalleryItems(prev => {
      const updated = prev.filter(g => g.id !== id);
      persistence.set('food_coop_gallery', JSON.stringify(updated));
      return updated;
    });
    if (navigator.onLine) {
      await deleteGalleryItem(id);
    }
  };

  const handleFulfillOrderDirect = async (order: MarketOrder) => {
    if (!window.confirm(`Mark order for ${order.unitsRequested} ${order.unitType}(s) of ${order.cropType} (${order.customerName}) as Fulfilled?`)) {
      return;
    }

    lastLocalWriteRef.current = Date.now();
    const updatedOrder: MarketOrder = { ...order, status: OrderStatus.FULFILLED, synced: false };
    setMarketOrders(prev => {
      const updated = prev.map(o => o.id === order.id ? updatedOrder : o);
      persistence.set('food_coop_orders', JSON.stringify(updated));
      return updated;
    });

    if (order.produceId) {
      setProduceListings(prev => {
        const target = prev.find(p => p.id === order.produceId);
        if (!target) return prev;
        const remaining = Math.max(0, target.unitsAvailable - order.unitsRequested);
        const updatedProd: ProduceListing = {
          ...target,
          unitsAvailable: remaining,
          status: remaining <= 0 ? 'SOLD_OUT' : 'AVAILABLE',
          synced: false
        };
        const newList = prev.map(p => p.id === target.id ? updatedProd : p);
        persistence.set('food_coop_produce', JSON.stringify(newList));
        if (navigator.onLine) {
          saveProduce(updatedProd).then(ok => {
            if (ok) {
              setProduceListings(cur => cur.map(p => p.id === updatedProd.id ? { ...p, synced: true } : p));
            }
          }).catch(e => console.error("Inventory update failed:", e));
        }
        return newList;
      });
    }

    if (navigator.onLine) {
      saveOrder(updatedOrder)
        .then((success) => {
          if (success) {
            setMarketOrders(prev => {
              const syncedList = prev.map(o => o.id === order.id ? { ...o, synced: true } : o);
              persistence.set('food_coop_orders', JSON.stringify(syncedList));
              return syncedList;
            });
          }
        })
        .catch(err => console.error("Background order fulfill save failed:", err));
    }
  };

  const handleClearTestOrder = async (orderId: string) => {
    if (window.confirm("Are you sure you want to delete this order?")) {
      lastLocalWriteRef.current = Date.now();
      setMarketOrders(prev => {
        const updated = prev.filter(o => o.id !== orderId);
        persistence.set('food_coop_orders', JSON.stringify(updated));
        return updated;
      });
      if (navigator.onLine) {
        void deleteOrder(orderId);
      }
    }
  };

  const handleFulfillDirectOrder = (order: MarketOrder) => {
    const product = produceListings.find(p => p.id === order.produceId);
    const unitPrice = product ? product.sellingPrice : (order.unitPrice || 0);
    
    setFulfillmentData({
      date: new Date().toISOString().split('T')[0],
      cropType: order.cropType,
      unitType: order.unitType,
      farmerName: order.supplierName || '',
      farmerPhone: order.supplierPhone || '',
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      unitsSold: order.unitsRequested,
      unitPrice: unitPrice,
      cluster: order.cluster,
      orderId: order.id,
      produceId: order.produceId,
      deliveryFee: order.deliveryFee
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const directOrders = useMemo(() => {
    if (!agentIdentity) return [];
    return marketOrders.filter(o => 
      o.isDirectOrder && 
      o.status === OrderStatus.OPEN && 
      (agentIdentity.role === SystemRole.MANAGER || agentIdentity.role === SystemRole.SYSTEM_DEVELOPER || o.cluster === agentIdentity.cluster)
    );
  }, [marketOrders, agentIdentity]);

  // Edit Produce State
  const [editingProduceId, setEditingProduceId] = useState<string | null>(null);
  const [produceInitialData, setProduceInitialData] = useState<ProduceListing | undefined>(undefined);

  // AI Report State
  const [reportData, setReportData] = useState<string | null>(null);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [boardTimeFilter, setBoardTimeFilter] = useState<'7' | '14' | '28' | 'all'>('all');

  // VERSION CHECK - Force re-auth but SAFEGUARD data
  useEffect(() => {
    const storedVersion = persistence.get('app_version');
    if (storedVersion !== APP_VERSION) {
      console.log('New Version Detected: Migrating Session & Ensuring Data Safety');
      
      // SAFETY GUARANTEE: We NEVER wipe 'food_coop_data', 'food_coop_orders', etc. here.
      // This ensures agents who worked offline do not lose their entries during an update.
      // We only clear the SESSION to force re-authentication and fresh sync.
      
      persistence.remove('agent_session'); // Force logout to ensure auth is fresh
      persistence.set('app_version', APP_VERSION); // Update version marker
      
      // Clear in-memory session only
      setAgentIdentity(null);
      
      // Force Login on Version Update so new code is authorized properly
      setCurrentPortal('LOGIN'); 
      supabase.auth.signOut().catch(() => {});
    }
  }, []);

  // Initial Load - Check for Register Mode in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'register' && !agentIdentity) {
      // Invite Link -> Force Login Page (which handles registration)
      setCurrentPortal('LOGIN');
    }
  }, [agentIdentity]);

  // Connectivity Listener
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      console.log("Network restored. Initiating pending sync...");
      syncPendingData();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [records, produceListings, marketOrders]);

  // Sync Logic (parallelized, zero redundant full-table reloads)
  const syncPendingData = useCallback(async (alsoFetchCloud = false) => {
    if (syncLock.current || !navigator.onLine) return;

    const pendingRecords = records.filter(r => r.synced === false || r.synced === undefined);
    const pendingProduce = produceListings.filter(p => p.synced === false || p.synced === undefined);
    const pendingOrders = marketOrders.filter(o => o.synced === false || o.synced === undefined);
    const pendingGallery = galleryItems.filter(g => g.synced === false);

    const hasPending = pendingRecords.length > 0 || pendingProduce.length > 0 || pendingOrders.length > 0 || pendingGallery.length > 0;
    if (!hasPending && !alsoFetchCloud) return;

    syncLock.current = true;
    setIsSyncing(true);

    try {
      const tasks: Promise<void>[] = [];

      if (pendingRecords.length > 0) {
        tasks.push(
          Promise.allSettled(pendingRecords.map(async (record) => {
            const success = await saveRecord(record);
            return success ? record.id : null;
          })).then(results => {
            const syncedIds = new Set(results.map(r => r.status === 'fulfilled' ? r.value : null).filter(Boolean) as string[]);
            if (syncedIds.size > 0) {
              setRecords(prev => {
                const updated = prev.map(r => syncedIds.has(r.id) ? { ...r, synced: true } : r);
                persistence.set('food_coop_data', JSON.stringify(updated));
                return updated;
              });
            }
          })
        );
      }

      if (pendingProduce.length > 0) {
        tasks.push(
          Promise.allSettled(pendingProduce.map(async (item) => {
            const success = await saveProduce(item);
            return success ? item.id : null;
          })).then(results => {
            const syncedIds = new Set(results.map(r => r.status === 'fulfilled' ? r.value : null).filter(Boolean) as string[]);
            if (syncedIds.size > 0) {
              setProduceListings(prev => {
                const updated = prev.map(p => syncedIds.has(p.id) ? { ...p, synced: true } : p);
                persistence.set('food_coop_produce', JSON.stringify(updated));
                return updated;
              });
            }
          })
        );
      }

      if (pendingOrders.length > 0) {
        tasks.push(
          Promise.allSettled(pendingOrders.map(async (order) => {
            const success = await saveOrder(order);
            return success ? order.id : null;
          })).then(results => {
            const syncedIds = new Set(results.map(r => r.status === 'fulfilled' ? r.value : null).filter(Boolean) as string[]);
            if (syncedIds.size > 0) {
              setMarketOrders(prev => {
                const updated = prev.map(o => syncedIds.has(o.id) ? { ...o, synced: true } : o);
                persistence.set('food_coop_orders', JSON.stringify(updated));
                return updated;
              });
            }
          })
        );
      }

      if (pendingGallery.length > 0) {
        tasks.push(
          Promise.allSettled(pendingGallery.map(async (item) => {
            const success = await saveGalleryItem(item);
            return success ? item.id : null;
          })).then(results => {
            const syncedIds = new Set(results.map(r => r.status === 'fulfilled' ? r.value : null).filter(Boolean) as string[]);
            if (syncedIds.size > 0) {
              setGalleryItems(prev => {
                const updated = prev.map(g => syncedIds.has(g.id) ? { ...g, synced: true } : g);
                persistence.set('food_coop_gallery', JSON.stringify(updated));
                return updated;
              });
            }
          })
        );
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }

      if (alsoFetchCloud) {
        await loadCloudData();
      }
    } catch (e) {
      console.error("Sync process interrupted:", e);
    } finally {
      setIsSyncing(false);
      syncLock.current = false;
    }
  }, [records, produceListings, marketOrders, galleryItems]);

  // Use refs to stabilize dependencies in Auth Listener to avoid re-subscription
  // which can cause race conditions during logout
  const syncPendingDataRef = useRef(syncPendingData);
  const currentPortalRef = useRef(currentPortal);
  
  useEffect(() => { syncPendingDataRef.current = syncPendingData; }, [syncPendingData]);
  useEffect(() => { currentPortalRef.current = currentPortal; }, [currentPortal]);

  // Listen for Supabase Auth Changes
  useEffect(() => {
    const handleForceLogout = () => { console.log("Force logout triggered"); setAgentIdentity(null); persistence.remove("agent_session"); supabase.auth.signOut().catch(() => {}); setCurrentPortal("LOGIN"); }; window.addEventListener("force_logout", handleForceLogout);
    // Check initial session
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      // If there's an error (like Invalid Refresh Token), clear the session and force signout
      if (error || !session) {
        if (error) {
          const msg = error.message.toLowerCase();
          if (!msg.includes('refresh token')) {
            console.warn("Session error detected, cleaning up:", error.message);
            supabase.auth.signOut().catch(() => {});
          }
        }
      }
    }).catch(e => {
        const msg = (e.message || e.toString() || '').toLowerCase();
        if (!msg.includes('refresh token')) {
           console.warn("Exception during getSession:", e);
           supabase.auth.signOut().catch(() => {});
        }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'INITIAL_SESSION' && !session) {
        const saved = persistence.get('agent_session');
        if (!saved) {
           setAgentIdentity(null);
        }
      } else if ((event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') && session?.user) {
        const meta = session.user.user_metadata || {};
        
        // 1. Check for existing profile locally first to be fast
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', session.user.id)
          .maybeSingle();

        if (profile) {
          // Preserve local additions like homesteadName that might not be in DB schema
          const localSessionStr = persistence.get('agent_session');
          let localSession: any = {};
          try { if (localSessionStr) localSession = JSON.parse(localSessionStr); } catch(e){}

          const identity = {
            ...profile,
            homesteadName: profile.homesteadName || profile.homestead_name || localSession.homesteadName
          } as AgentIdentity;
          
          setAgentIdentity(identity);
          persistence.set('agent_session', JSON.stringify(identity));
          if (currentPortalRef.current === 'LOGIN') setCurrentPortal('HOME');
          
          if (navigator.onLine) {
             // Exclude email in update if it causes issues, but usually fine here if column exists
             // Safe to omit if schema is shaky
             await supabase.from('profiles').update({
                last_sign_in_at: new Date().toISOString(),
             }).eq('id', session.user.id);
          }
        } else {
          // 2. Profile Missing? It's likely an Invited User clicking the link.
          // We MUST create the profile row now, or they won't show up in the Users Table.
          if (meta.full_name && meta.role) {
             console.log("Auto-Creating Profile from Invite Metadata...");
             
             // Use REST API to bypass any client-side race conditions
             const url = `${getEnv('VITE_SUPABASE_URL')}/rest/v1/profiles`;
             const response = await fetch(url, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'apikey': getEnv('VITE_SUPABASE_ANON_KEY'),
                  'Authorization': `Bearer ${session.access_token}`,
                  'Prefer': 'resolution=merge-duplicates'
                },
                body: JSON.stringify({
                    id: session.user.id,
                    name: meta.full_name,
                    phone: meta.phone || session.user.phone || session.user.email, // Use phone from metadata if available
                    role: meta.role,
                    cluster: meta.cluster || '-',
                    passcode: '0000',
                    status: 'ACTIVE',
                    // REMOVED EMAIL to prevent PGRST204 error
                    provider: 'email_invite',
                    created_at: new Date().toISOString()
                })
             });

             if (response.ok) {
                // Profile Created. Now load it to log them in fully.
                const { data: newProfile } = await supabase
                  .from('profiles')
                  .select('*')
                  .eq('id', session.user.id)
                  .single();
                
                if (newProfile) {
                   const localSessionStr = persistence.get('agent_session');
                   let localSession: any = {};
                   try { if (localSessionStr) localSession = JSON.parse(localSessionStr); } catch(e){}

                   const identity = {
                     ...newProfile,
                     homesteadName: newProfile.homesteadName || newProfile.homestead_name || localSession.homesteadName
                   } as AgentIdentity;

                   setAgentIdentity(identity);
                   persistence.set('agent_session', JSON.stringify(identity));
                   if (currentPortalRef.current === 'LOGIN') setCurrentPortal('HOME');
                }
                
                // FORCE REFRESH of users list so Admin sees the new user immediately
                if (syncPendingDataRef.current) syncPendingDataRef.current();
             }
          } else {
             // 3. Metadata missing? Send to Login Page to complete profile manually
             // Only redirect if NOT already on login page to avoid loops
             if (currentPortalRef.current !== 'LOGIN') {
                 setCurrentPortal('LOGIN');
             }
          }
        }

        setTimeout(() => { if (syncPendingDataRef.current) syncPendingDataRef.current(); }, 1000);

      } else if (event === 'SIGNED_OUT') {
        setAgentIdentity(null);
        persistence.remove('agent_session');
        setCurrentPortal('HOME'); // Logout -> Home Page
        hasSyncedLegacyData.current = false;
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []); // Empty dependency array ensures stable listener

  const handleLoginSuccess = (identity: AgentIdentity) => {
    setAgentIdentity(identity);
    persistence.set('agent_session', JSON.stringify(identity));
    setCurrentPortal('HOME');
    setTimeout(() => syncPendingData(true), 500);
  };

  // CLEANUP: Access strictly based on role.
  const isSystemDev = agentIdentity?.role === SystemRole.SYSTEM_DEVELOPER || isSuperAgent(agentIdentity?.phone);
  
  const canManageNews = isSystemDev || 
    agentIdentity?.role === SystemRole.MANAGER || 
    agentIdentity?.role === SystemRole.SALES_MANAGER || 
    isSuperAgent(agentIdentity?.phone);

  const isPrivilegedRole = (agent: AgentIdentity | null) => {
    if (!agent) return false;
    return isSystemDev || 
           agent.role === SystemRole.MANAGER || 
           agent.role === SystemRole.FINANCE_OFFICER || 
           agent.role === SystemRole.AUDITOR ||
           agent.role === SystemRole.SALES_MANAGER ||
           isSuperAgent(agent.phone);
  };

  const availablePortals = useMemo<PortalType[]>(() => {
    const guestPortals: PortalType[] = ['HOME', 'NEWS', 'GALLERY', 'WEATHER', 'ABOUT', 'CONTACT', 'PRODUCTS', 'HOMESTEAD', 'MY_FARM', 'COOP_RANKING'];
    if (!agentIdentity) return guestPortals;
    
    // GUEST FARMER (Not tied to any coop)
    if (agentIdentity.role === SystemRole.FARMER && agentIdentity.cluster === 'Guest') {
      return ['HOME', 'NEWS', 'GALLERY', 'WEATHER', 'ABOUT', 'CONTACT', 'PRODUCTS', 'HOMESTEAD', 'MY_FARM', 'FARM_DATA', 'COOP_RANKING'];
    }

    // Add FORUM & GALLERY to logged in base
    const loggedInBase: PortalType[] = ['HOME', 'NEWS', 'GALLERY', 'WEATHER', 'ABOUT', 'CONTACT', 'PRODUCTS', 'MARKET', 'FORMS', 'FARM_DATA', 'TABLE_BANKING', 'FOOD_BANK_VOUCHERS', 'FORUM', 'HOMESTEAD', 'MY_FARM', 'COOP_RANKING'];
    
    // STRICT ACCESS CONTROL: Only SYSTEM_DEVELOPER sees the SYSTEM portal.
    if (isSystemDev) {
      const devBase = [...loggedInBase, 'FINANCE', 'AUDIT', 'BOARD', 'SYSTEM'];
      // Only true system developers (not just super agents) can see VOUCHERS
      if (agentIdentity.role === SystemRole.SYSTEM_DEVELOPER) {
        devBase.push('VOUCHERS');
      }
      return devBase as PortalType[];
    }
    
    if (agentIdentity.role === SystemRole.SUPPLIER) return loggedInBase;
    
    let base = [...loggedInBase];
    if (agentIdentity.role === SystemRole.FINANCE_OFFICER) {
      base.push('FINANCE');
    }
    else if (agentIdentity.role === SystemRole.AUDITOR) {
      base.push('AUDIT');
    }
    else if (agentIdentity.role === SystemRole.MANAGER) {
      // Director/Manager Access: Finance, Audit, Board, Invite.
      // EXPLICITLY NO SYSTEM PORTAL.
      base.push('FINANCE', 'AUDIT', 'BOARD', 'INVITE');
    }
    else if (agentIdentity.role === SystemRole.SALES_MANAGER) {
      // General Sales Manager Access: Invite
      base.push('INVITE');
    }
    
    return base;
  }, [agentIdentity, isSystemDev]);

  const loadCloudData = useCallback(async () => {
    if (!navigator.onLine || isCloudLoadingRef.current) return;
    isCloudLoadingRef.current = true;
    setIsSyncing(true);
    try {
      // Fetch all independent cloud tables in PARALLEL (5x faster than sequential awaits)
      const [usersRes, recordsRes, ordersRes, produceRes, forumRes, newsRes, galleryRes] = await Promise.allSettled([
        fetchUsers(),
        fetchRecords(),
        fetchOrders(),
        fetchProduce(),
        fetchForumPosts(),
        fetchNewsArticles(),
        fetchGalleryItems()
      ]);

      if (usersRes.status === 'fulfilled' && usersRes.value && usersRes.value.length > 0) {
        setUsers(usersRes.value);
        persistence.set('coop_users', JSON.stringify(usersRes.value));
      }

      if (recordsRes.status === 'fulfilled' && recordsRes.value && recordsRes.value.length > 0) {
        const sbRecords = recordsRes.value;
        setRecords(prev => {
          const merged = mergeData(sbRecords, prev).filter(r =>
            r.cluster &&
            r.cluster !== 'Unassigned' &&
            !r.cluster.toLowerCase().includes('test') &&
            r.id !== 'test_123' &&
            r.id !== 'TEST_999'
          );
          persistence.set('food_coop_data', JSON.stringify(merged));
          return merged;
        });
      }

      if (ordersRes.status === 'fulfilled' && ordersRes.value) {
        const sbOrders = ordersRes.value;
        setMarketOrders(prev => {
          const unsyncedLocal = prev.filter(o => o.synced === false);
          const merged = mergeData(sbOrders, unsyncedLocal).filter(isValidCop31OrFutureOrder);
          persistence.set('food_coop_orders', JSON.stringify(merged));
          return merged;
        });
      }

      if (produceRes.status === 'fulfilled' && produceRes.value && produceRes.value.length > 0) {
        const sbProduce = produceRes.value;
        setProduceListings(prev => {
          const merged = mergeData(sbProduce, prev);
          persistence.set('food_coop_produce', JSON.stringify(merged));
          return merged;
        });
      }

      if (forumRes.status === 'fulfilled' && forumRes.value && forumRes.value.length > 0) {
        const sbForumPosts = forumRes.value;
        setForumPosts(prev => {
          const merged = mergeData(sbForumPosts, prev);
          persistence.set('food_coop_forum_posts', JSON.stringify(merged));
          return merged;
        });
      }

      if (newsRes.status === 'fulfilled' && newsRes.value && newsRes.value.length > 0) {
        const sbNewsArticles = newsRes.value;
        setNewsArticles(prev => {
          const merged = mergeData(sbNewsArticles, prev);
          persistence.set('food_coop_news', JSON.stringify(merged));
          return merged;
        });
      }

      if (galleryRes.status === 'fulfilled' && galleryRes.value) {
        const sbGallery = galleryRes.value;
        setGalleryItems(prev => {
          const unsyncedLocal = prev.filter(g => g.synced === false);
          const merged = mergeData(sbGallery, unsyncedLocal);
          persistence.set('food_coop_gallery', JSON.stringify(merged));
          return merged;
        });
      }

      setLastSyncTime(new Date());
    } catch (e) {
      console.error("Global Sync failed:", e);
    } finally {
      setIsSyncing(false);
      isCloudLoadingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const savedUsers = persistence.get('coop_users');
    if (savedUsers) { try { setUsers(JSON.parse(savedUsers)); } catch (e) { } }
    if (navigator.onLine) loadCloudData();
  }, [loadCloudData]);

  useEffect(() => {
    // Poll cleanly without duplicate double-fetches; skip while tab is backgrounded
    const interval = setInterval(() => {
      if (navigator.onLine && !document.hidden) {
        void syncPendingDataRef.current(false);
        void loadCloudData();
      }
    }, Math.max(SYNC_POLLING_INTERVAL, 60000));

    // Debounce realtime events & ignore self-triggered echoes within 2.5s of our own write
    const channel = supabase.channel('global_changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        if (!navigator.onLine || document.hidden) return;
        if (Date.now() - lastLocalWriteRef.current < 2500) return;
        if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
        realtimeDebounceRef.current = setTimeout(() => {
          void loadCloudData();
        }, 3000);
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      supabase.removeChannel(channel);
    };
  }, [loadCloudData]);

  const filteredRecords = useMemo(() => {
    let base = records.filter(r => r.id && r.date);
    if (agentIdentity) {
      const isPrivileged = isSystemDev || 
                           agentIdentity.role === SystemRole.MANAGER || 
                           agentIdentity.role === SystemRole.FINANCE_OFFICER ||
                           agentIdentity.role === SystemRole.AUDITOR;
      if (!isPrivileged) {
        base = base.filter(r => normalizePhone(r.agentPhone) === normalizePhone(agentIdentity.phone));
      }
    }
    return base;
  }, [records, isSystemDev, agentIdentity]);

  const stats = useMemo(() => {
    const relevantRecords = filteredRecords;
    const verifiedComm = relevantRecords.filter(r => r.status === RecordStatus.VERIFIED).reduce((a, b) => a + Number(b.coopProfit), 0);
    const awaitingAuditComm = relevantRecords.filter(r => r.status === RecordStatus.VALIDATED).reduce((a, b) => a + Number(b.coopProfit), 0);
    // Updated stats logic to group legacy statuses with new workflow statuses
    const awaitingFinanceComm = relevantRecords.filter(r => r.status === RecordStatus.PAID || r.status === RecordStatus.COMPLETE).reduce((a, b) => a + Number(b.coopProfit), 0);
    const dueComm = relevantRecords.filter(r => r.status === RecordStatus.DRAFT || r.status === RecordStatus.PENDING).reduce((a, b) => a + Number(b.coopProfit), 0);
    return { awaitingAuditComm, awaitingFinanceComm, approvedComm: verifiedComm, dueComm };
  }, [filteredRecords]);

  const dynamicClusters = useMemo(() => {
    const fromUsers = users.map(u => u.cluster).filter((c): c is string => Boolean(c));
    const fromRecords = records.map(r => r.cluster).filter((c): c is string => Boolean(c));
    const fromProduce = produceListings.map(p => p.cluster).filter((c): c is string => Boolean(c));
    const fromOrders = marketOrders.map(o => o.cluster).filter((c): c is string => Boolean(c));
    return Array.from(new Set([...FOOD_COOPS, ...customFoodCoops, ...fromUsers, ...fromRecords, ...fromProduce, ...fromOrders])).filter((c): c is string => c !== '-');
  }, [users, records, produceListings, marketOrders, customFoodCoops]);

  const homeMetrics = useMemo<{ clusterPerformance: [string, FoodCoopMetric][] }>(() => {
    const rLog = records;
    const clusterMap: Record<string, FoodCoopMetric> = dynamicClusters.reduce((acc, c) => {
        acc[c] = { volume: 0, profit: 0 };
        return acc;
    }, {} as Record<string, FoodCoopMetric>);

    // Add historical offset first
    Object.keys(HISTORICAL_COMMISSIONS).forEach(cluster => {
      if (!clusterMap[cluster]) {
         clusterMap[cluster] = { volume: 0, profit: 0 };
      }
      clusterMap[cluster].volume += HISTORICAL_COMMISSIONS[cluster] * 10;
      clusterMap[cluster].profit += HISTORICAL_COMMISSIONS[cluster];
    });

    rLog.forEach(r => {
      if (
        r.status === RecordStatus.COMPLETE || 
        r.status === RecordStatus.PAID || 
        r.status === RecordStatus.VERIFIED || 
        r.status === RecordStatus.VALIDATED
      ) {
        if (!isJulyOnwards(r.date) || r.cropType?.startsWith('Table Banking')) return;
        const cluster = r.cluster || 'Unknown';
        if (!clusterMap[cluster]) clusterMap[cluster] = { volume: 0, profit: 0 };
        clusterMap[cluster].volume += Number(r.totalSale);
        clusterMap[cluster].profit += Number(r.coopProfit);
      }
    });
    
    const clusterPerformance = (Object.entries(clusterMap) as [string, FoodCoopMetric][]).sort((a, b) => b[1].profit - a[1].profit);
    return { clusterPerformance };
  }, [records, dynamicClusters]);

  // Explicit typing for useMemo to avoid inference errors
  const boardMetrics = useMemo<{ clusterPerformance: [string, FoodCoopMetric][] }>(() => {
    const now = new Date();
    const rLog = records.filter(r => {
      if (!isJulyOnwards(r.date) || r.cropType?.startsWith('Table Banking')) return false;
      if (boardTimeFilter === 'all') return true;
      const recordDate = new Date(r.createdAt || r.date);
      const diffTime = Math.abs(now.getTime() - recordDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays <= parseInt(boardTimeFilter);
    });
    
    // 1. Initialize ALL clusters with 0 values to ensure clusters always show
    const clusterMap: Record<string, FoodCoopMetric> = dynamicClusters.reduce((acc, c) => {
        acc[c] = { volume: 0, profit: 0 };
        return acc;
    }, {} as Record<string, FoodCoopMetric>);

    // Add historical offset if we are viewing 'all' time
    if (boardTimeFilter === 'all') {
      Object.keys(HISTORICAL_COMMISSIONS).forEach(cluster => {
        if (!clusterMap[cluster]) {
           clusterMap[cluster] = { volume: 0, profit: 0 };
        }
        clusterMap[cluster].volume += HISTORICAL_COMMISSIONS[cluster] * 10;
        clusterMap[cluster].profit += HISTORICAL_COMMISSIONS[cluster];
      });
    }

    // 2. Aggregate data (Only approved and verified records)
    rLog.forEach(r => {
      if (
        r.status === RecordStatus.COMPLETE || 
        r.status === RecordStatus.PAID || 
        r.status === RecordStatus.VERIFIED || 
        r.status === RecordStatus.VALIDATED
      ) {
        const cluster = r.cluster || 'Unknown';
        if (!clusterMap[cluster]) clusterMap[cluster] = { volume: 0, profit: 0 };
        clusterMap[cluster].volume += Number(r.totalSale);
        clusterMap[cluster].profit += Number(r.coopProfit);
      }
    });
    
    // Explicitly cast Object.entries result to assist TS inference
    const clusterPerformance = (Object.entries(clusterMap) as [string, FoodCoopMetric][]).sort((a, b) => b[1].profit - a[1].profit);
    return { clusterPerformance };
  }, [records, dynamicClusters, boardTimeFilter]);

  // Calculate Grand Totals for Board Portal (All Time)
  const grandTotalVolume = useMemo(() => homeMetrics.clusterPerformance.reduce((a, b) => a + b[1].volume, 0), [homeMetrics]);
  const grandTotalCommission = useMemo(() => homeMetrics.clusterPerformance.reduce((a, b) => a + b[1].profit, 0), [homeMetrics]);

  const pendingSyncCount = useMemo(() => {
    const pRecords = records.filter(r => r.synced === false || r.synced === undefined).length;
    const pProduce = produceListings.filter(p => p.synced === false || p.synced === undefined).length;
    const pOrders = marketOrders.filter(o => o.synced === false || o.synced === undefined).length;
    const pGallery = galleryItems.filter(g => g.synced === false).length;
    return pRecords + pProduce + pOrders + pGallery;
  }, [records, produceListings, marketOrders, galleryItems]);

  const handleEditProduce = (listing: ProduceListing) => {
    setEditingProduceId(listing.id);
    setProduceInitialData(listing);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddProduce = async (data: {
    date: string; cropType: string; unitType: string; unitsAvailable: number; sellingPrice: number; wholesalePrice?: number; supplierName: string; supplierPhone: string; images: string[]; cluster?: string;
  }) => {
    
    // Handle Editing Existing Listing
    if (editingProduceId) {
       const existing = produceListings.find(p => p.id === editingProduceId);
       if (existing) {
          const updated: ProduceListing = {
             ...existing,
             date: data.date,
             cropType: data.cropType,
             unitType: data.unitType,
             unitsAvailable: data.unitsAvailable,
             sellingPrice: data.sellingPrice,
             wholesalePrice: data.wholesalePrice,
             supplierName: data.supplierName,
             supplierPhone: data.supplierPhone,
             images: data.images,
             cluster: data.cluster || existing.cluster,
             synced: false
          };
          
          setProduceListings(prev => {
              const updatedList = prev.map(p => p.id === editingProduceId ? updated : p);
              persistence.set('food_coop_produce', JSON.stringify(updatedList));
              return updatedList;
          });
          
          setEditingProduceId(null);
          setProduceInitialData(undefined);
          
          try {
              const success = await saveProduce(updated);
              if (success) {
                   setProduceListings(prev => prev.map(p => p.id === updated.id ? { ...p, synced: true } : p));
              }
          } catch (err) { console.error("Update sync failed", err); }
          return;
       }
    }

    // Handle Creating New Listing
    const clusterValue = data.cluster || (agentIdentity?.cluster && agentIdentity.cluster !== '-' ? agentIdentity.cluster : 'Mariwa');
    const newListing: ProduceListing = {
      id: 'LST-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
      date: data.date,
      cropType: data.cropType,
      unitsAvailable: data.unitsAvailable,
      unitType: data.unitType,
      sellingPrice: data.sellingPrice,
      wholesalePrice: data.wholesalePrice,
      supplierName: data.supplierName,
      supplierPhone: data.supplierPhone,
      cluster: clusterValue,
      status: 'AVAILABLE',
      images: data.images,
      synced: false // Start as unsynced
    };
    
    setProduceListings(prev => {
        const updated = [newListing, ...prev];
        persistence.set('food_coop_produce', JSON.stringify(updated));
        return updated;
    });

    try { 
      const success = await saveProduce(newListing); 
      if (success) {
        setProduceListings(prev => {
          const updated = prev.map(p => p.id === newListing.id ? { ...p, synced: true } : p);
          persistence.set('food_coop_produce', JSON.stringify(updated));
          return updated;
        });
      }
    } catch (err) { 
      console.error("Produce sync failed (saved locally):", err); 
    }
  };

  const handleUpdateProduceStock = async (id: string, newUnits: number) => {
    const listing = produceListings.find(p => p.id === id);
    if (!listing) return;
    const updated = { 
      ...listing, 
      unitsAvailable: newUnits, 
      status: newUnits <= 0 ? 'SOLD_OUT' : 'AVAILABLE',
      synced: false 
    } as ProduceListing;
    
    setProduceListings(prev => {
      const updatedList = prev.map(p => p.id === id ? updated : p);
      persistence.set('food_coop_produce', JSON.stringify(updatedList));
      return updatedList;
    });
    
    try { 
      const success = await saveProduce(updated); 
      if (success) {
         setProduceListings(prev => prev.map(p => p.id === id ? { ...p, synced: true } : p));
      }
    } catch (err) { console.error("Stock update sync failed:", err); }
  };

  const handleFulfillOrder = (order: MarketOrder) => {
    const listing = produceListings.find(p => p.cropType === order.cropType && p.cluster === order.cluster && p.status === 'AVAILABLE');
    
    // Check if the order's customer phone matches the current agent's phone
    // If they match, it is a Self Order (Auto-populate everything)
    // If they differ, it is a Customer Order (Clear customer details for verification)
    const isSelfOrder = normalizePhone(order.customerPhone) === normalizePhone(agentIdentity?.phone);

    setCurrentPortal('MARKET');
    setMarketView('SALES');
    setFulfillmentData({
      cropType: order.cropType,
      unitsSold: order.unitsRequested,
      unitType: order.unitType,
      
      // Conditional Auto-population
      customerName: isSelfOrder ? order.customerName : '',
      customerPhone: isSelfOrder ? order.customerPhone : '',
      
      orderId: order.id,
      produceId: listing?.id,
      farmerName: listing?.supplierName || 'Food Coop',
      farmerPhone: listing?.supplierPhone || 'COOP-INTERNAL',
      unitPrice: listing?.sellingPrice || 0,
      cluster: order.cluster
    });
    window.scrollTo({ top: 600, behavior: 'smooth' });
  };

  const handleEditRecord = (record: SaleRecord) => {
    setEditingId(record.id);
    setFulfillmentData({
      cropType: record.cropType,
      unitsSold: record.unitsSold,
      unitType: record.unitType,
      customerName: record.customerName,
      customerPhone: record.customerPhone,
      farmerName: record.farmerName,
      farmerPhone: record.farmerPhone,
      unitPrice: record.unitPrice,
      cluster: record.cluster,
      orderId: record.orderId,
      produceId: record.produceId
    });
    setCurrentPortal('MARKET');
    setMarketView('SALES');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlaceOrder = async (listing: ProduceListing) => {
    if (!agentIdentity) {
      alert("Authentication Required: Please login to place an order.");
      setCurrentPortal('LOGIN');
      return;
    }

    let targetName = agentIdentity.name;
    let targetPhone = agentIdentity.phone;

    // Special Logic for Sales Agents: Prompt for Self vs Customer
    if (agentIdentity.role === SystemRole.SALES_AGENT) {
       const isSelf = window.confirm(`Is this order for yourself (${agentIdentity.name})?\n\nOK = Yes, for Me\nCancel = No, for a Customer`);
       
       if (!isSelf) {
          const cName = window.prompt("Enter Customer Name:");
          if (!cName) return; // Cancelled
          
          const cPhone = window.prompt("Enter Customer Phone Number:");
          if (!cPhone) return; // Cancelled
          
          targetName = cName;
          targetPhone = cPhone;
       }
    }

    const qty = window.prompt(`How many ${listing.unitType} of ${listing.cropType} would you like to order? (Available: ${listing.unitsAvailable})`, "1");
    if (qty === null) return;
    const units = parseFloat(qty);
    if (isNaN(units) || units <= 0 || units > listing.unitsAvailable) {
      alert("Invalid Quantity: Please enter a number between 1 and " + listing.unitsAvailable);
      return;
    }

    const newOrder: MarketOrder = {
      id: 'ORD-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
      date: new Date().toISOString().split('T')[0],
      cropType: listing.cropType,
      unitsRequested: units,
      unitType: listing.unitType,
      customerName: targetName,
      customerPhone: targetPhone,
      status: OrderStatus.OPEN,
      agentPhone: '', // Agent phone is tracked via user session/creator usually, explicitly empty here as per schema default
      cluster: listing.cluster,
      synced: false
    };

    setMarketOrders(prev => {
      const updated = [newOrder, ...prev];
      persistence.set('food_coop_orders', JSON.stringify(updated));
      return updated;
    });

    try {
      const success = await saveOrder(newOrder);
      if (success) {
         setMarketOrders(prev => prev.map(o => o.id === newOrder.id ? { ...o, synced: true } : o));
         alert("Order Successful: Your request for " + units + " " + listing.unitType + " of " + listing.cropType + " has been placed. Payment is on delivery.");
      } else {
         alert("Order Saved Locally (Offline): Will sync when connection is restored.");
      }
    } catch (err) {
      console.error("Order sync failed:", err);
    }
  };

  const handleDeleteProduce = async (id: string) => {
    if (!window.confirm("Action required: Permanent deletion of harvest listing ID: " + id + ". Continue?")) return;
    const newBlacklist = [...deletedProduceIds, id];
    setDeletedProduceIds(newBlacklist);
    persistence.set('deleted_produce_blacklist', JSON.stringify(newBlacklist));
    setProduceListings(prev => {
        const updated = prev.filter(p => p.id !== id);
        persistence.set('food_coop_produce', JSON.stringify(updated));
        return updated;
    });
    try { await deleteProduce(id); } catch (err) { console.error("Produce deletion sync failed:", err); }
  };

  const handleDeleteAllProduce = async () => {
    if (!window.confirm("CRITICAL ALERT: You are about to purge ALL produce listings from the entire system. This action is irreversible. Proceed?")) return;
    const currentIds = produceListings.map(p => p.id);
    const newBlacklist = Array.from(new Set([...deletedProduceIds, ...currentIds]));
    setDeletedProduceIds(newBlacklist);
    persistence.set('deleted_produce_blacklist', JSON.stringify(newBlacklist));
    setProduceListings([]);
    persistence.set('food_coop_produce', JSON.stringify([]));
    try { await deleteAllProduce(); alert("System Repository Purged."); } catch (err) { console.error("Purge failed:", err); }
  };

  const handlePurgeUsers = async () => {
    if (!window.confirm("CRITICAL SECURITY ALERT: Purge ALL registered users? This cannot be undone. Proceed?")) return;
    setUsers([]);
    persistence.set('coop_users', JSON.stringify([]));
    try { await deleteAllUsers(); alert("User Registry Purged."); } catch (err) { console.error("User purge failed:", err); }
  };

  const handlePurgeAuditLog = async () => {
    if (!window.confirm("CRITICAL AUDIT ALERT: You are about to wipe ALL transaction history records from the system. This action is permanent. Proceed?")) return;
    setRecords([]);
    persistence.set('food_coop_data', JSON.stringify([]));
    try { await deleteAllRecords(); alert("Trade Ledger Purged Successfully."); } catch (err) { console.error("Trade ledger purge failed:", err); }
  };

  const handlePurgeOrders = async () => {
    if (!window.confirm("CRITICAL MARKET ALERT: You are about to purge ALL market demand orders (unfulfilled). This action is permanent. Proceed?")) return;
    setMarketOrders([]);
    persistence.set('food_coop_orders', JSON.stringify([]));
    try { await deleteAllOrders(); alert("Order Repository Purged Successfully."); } catch (err) { console.error("Order purge failed:", err); }
  };

  const handleAddRecord = async (data: SaleFormSubmission) => {
    const finalCluster = data.cluster || agentIdentity?.cluster || 'Unassigned';
    
    if (finalCluster === 'Unassigned' || finalCluster.toLowerCase().includes('test')) {
      alert("Invalid or missing Food Coop. Please ensure a valid Food Coop is selected before submitting.");
      return;
    }

      if (editingId) {
      // UPDATE EXISTING RECORD
      const existing = records.find(r => r.id === editingId);
      if (existing) {
        lastLocalWriteRef.current = Date.now();
        const cluster = finalCluster;
        const totalSale = Number(data.unitsSold) * Number(data.unitPrice);
        let coopProfit = data.coopProfit !== undefined ? data.coopProfit : (totalSale * PROFIT_MARGIN) + 1;
        
        if (data.produceId) {
          const produce = produceListings.find(p => p.id === data.produceId);
          if (produce && produce.wholesalePrice !== undefined) {
            const totalProfit = (Number(data.unitPrice) - produce.wholesalePrice) * Number(data.unitsSold);
            coopProfit = totalProfit * 0.10 + 1;
          }
        }
        
        const signature = await computeHash({ ...data, id: editingId });
        const targetId = editingId;
        
        const updatedRecord: SaleRecord = {
          ...existing,
          ...data,
          cluster,
          totalSale,
          coopProfit,
          signature,
          synced: false // mark for sync
        };
        
        setRecords(prev => {
            const updated = prev.map(r => r.id === targetId ? updatedRecord : r);
            persistence.set('food_coop_data', JSON.stringify(updated));
            return updated;
        });
        
        setEditingId(null);
        setFulfillmentData(null);
        
        // Non-blocking background cloud save
        if (navigator.onLine) {
          saveRecord(updatedRecord)
            .then((success) => {
              if (success) {
                setRecords(prev => {
                  const syncedList = prev.map(r => r.id === targetId ? { ...r, synced: true } : r);
                  persistence.set('food_coop_data', JSON.stringify(syncedList));
                  return syncedList;
                });
              }
            })
            .catch(() => {});
        }
      }
    } else {
      // CREATE NEW RECORD
      lastLocalWriteRef.current = Date.now();
      const id = Math.random().toString(36).substring(2, 8).toUpperCase();
      const cluster = finalCluster;
      const totalSale = Number(data.unitsSold) * Number(data.unitPrice);
      let coopProfit = data.coopProfit !== undefined ? data.coopProfit : (totalSale * PROFIT_MARGIN) + 1;
      
      if (data.produceId) {
        const produce = produceListings.find(p => p.id === data.produceId);
        if (produce && produce.wholesalePrice !== undefined) {
          const totalProfit = (Number(data.unitPrice) - produce.wholesalePrice) * Number(data.unitsSold);
          coopProfit = totalProfit * 0.10 + 1;
        }
      }
      
      const signature = await computeHash({ ...data, id });
      
      // If the record is an aggregate submission, it requires finance/audit approval (PENDING).
      // Otherwise, we automatically mark it as VERIFIED since management only needs aggregate figures.
      const initialStatus = data.isAggregate ? RecordStatus.PENDING : RecordStatus.VERIFIED;
      
      const newRecord: SaleRecord = {
        ...data, id, totalSale, coopProfit, status: initialStatus, signature,
        createdAt: new Date().toISOString(), agentPhone: agentIdentity?.phone, agentName: agentIdentity?.name, cluster, synced: false
      };
      
      setRecords(prev => {
          const updated = [newRecord, ...prev];
          persistence.set('food_coop_data', JSON.stringify(updated));
          return updated;
      });

      if (data.orderId) {
        // Mark order as fulfilled locally immediately
        const targetOrder = marketOrders.find(o => o.id === data.orderId);
        const updatedOrders = marketOrders.map(o => o.id === data.orderId ? { ...o, status: OrderStatus.FULFILLED, synced: false } : o);
        setMarketOrders(updatedOrders);
        persistence.set('food_coop_orders', JSON.stringify(updatedOrders));
        
        if (targetOrder && navigator.onLine) {
          saveOrder({ ...targetOrder, status: OrderStatus.FULFILLED })
            .then((success) => {
              if (success) {
                setMarketOrders(prev => prev.map(o => o.id === data.orderId ? { ...o, synced: true } : o));
              }
            })
            .catch(err => console.error("Order fulfillment sync failed:", err));
        }
      }
      
      if (data.produceId) {
        setProduceListings(prev => {
          const target = prev.find(p => p.id === data.produceId);
          if (target) {
            const remaining = Math.max(0, target.unitsAvailable - data.unitsSold);
            const updated = { 
              ...target, 
              unitsAvailable: remaining,
              status: remaining <= 0 ? 'SOLD_OUT' : 'AVAILABLE',
              synced: false
            } as ProduceListing;
            
            const newList = prev.map(p => p.id === data.produceId ? updated : p);
            persistence.set('food_coop_produce', JSON.stringify(newList));
            saveProduce(updated).then(ok => {
                if (ok) setProduceListings(cur => cur.map(p => p.id === updated.id ? {...p, synced: true} : p));
            }).catch(e => console.error("Inventory sync failed:", e));
            return newList;
          }
          return prev;
        });
      }

      setFulfillmentData(null);
      // Non-blocking background cloud save
      if (navigator.onLine) {
        saveRecord(newRecord)
          .then((success) => {
            if (success) {
              setRecords(prev => {
                const syncedList = prev.map(r => r.id === id ? { ...r, synced: true } : r);
                persistence.set('food_coop_data', JSON.stringify(syncedList));
                return syncedList;
              });
            }
          })
          .catch(() => {});
      }
    }
  };

  const handleUpdateStatus = async (id: string, newStatus: RecordStatus) => {
    const record = records.find(r => r.id === id);
    if (!record) return;
    const updated = { ...record, status: newStatus, synced: false };
    setRecords(prev => {
        const updatedList = prev.map(r => r.id === id ? updated : r);
        persistence.set('food_coop_data', JSON.stringify(updatedList));
        return updatedList;
    });
    const success = await saveRecord(updated);
    if (success) {
       setRecords(prev => prev.map(r => r.id === id ? { ...r, synced: true } : r));
    }
  };

  const handleConfirmClusterRemittance = async (clusterName: string, date: string) => {
    // 1. Identify records
    const pendingClusterRecords = records.filter(r => 
      (r.status === RecordStatus.DRAFT || r.status === RecordStatus.PENDING) && 
      (r.cluster || 'Unassigned') === clusterName &&
      (r.date || 'Unknown Date') === date
    );

    if (pendingClusterRecords.length === 0) return;

    const totalComm = pendingClusterRecords.reduce((sum, r) => sum + Number(r.coopProfit), 0);

    if (!window.confirm(`CONFIRM REMITTANCE?\n\nFood Coop: ${clusterName}\nDate: ${date}\nTotal Commission: KSh ${totalComm.toLocaleString()}\nOrders: ${pendingClusterRecords.length}\n\nThis confirms that the commission for this food coop on this date has been received. Proceed?`)) {
      return;
    }

    // 2. Update Local State Optimistically
    const updatedRecords = records.map(r => {
      if ((r.status === RecordStatus.DRAFT || r.status === RecordStatus.PENDING) && (r.cluster || 'Unassigned') === clusterName && (r.date || 'Unknown Date') === date) {
        return { ...r, status: RecordStatus.COMPLETE, synced: false };
      }
      return r;
    });

    setRecords(updatedRecords);
    persistence.set('food_coop_data', JSON.stringify(updatedRecords));

    // 3. Sync to Backend
    // We update sequentially to ensure we can track success per record
    for (const r of pendingClusterRecords) {
       const updated = { ...r, status: RecordStatus.COMPLETE };
       const success = await saveRecord(updated);
       if (success) {
          setRecords(prev => {
             const updatedList = prev.map(item => item.id === r.id ? { ...item, status: RecordStatus.COMPLETE, synced: true } : item);
             persistence.set('food_coop_data', JSON.stringify(updatedList));
             return updatedList;
          });
       }
    }

    alert(`Remittance confirmation process completed for ${clusterName} on ${date}. Check the ledger for sync status.`);
  };

  const handleVerifyClusterRemittance = async (clusterName: string, date: string) => {
    // 1. Identify records
    const awaitingClusterRecords = records.filter(r => 
      (r.status === RecordStatus.PAID || r.status === RecordStatus.COMPLETE) && 
      (r.cluster || 'Unassigned') === clusterName &&
      (r.date || 'Unknown Date') === date
    );

    if (awaitingClusterRecords.length === 0) return;

    const totalComm = awaitingClusterRecords.reduce((sum, r) => sum + Number(r.coopProfit), 0);

    if (!window.confirm(`VERIFY & SEAL?\n\nFood Coop: ${clusterName}\nDate: ${date}\nTotal Commission: KSh ${totalComm.toLocaleString()}\nOrders: ${awaitingClusterRecords.length}\n\nThis confirms that the commission for this food coop on this date has been verified and sealed. Proceed?`)) {
      return;
    }

    // 2. Update Local State Optimistically
    const updatedRecords = records.map(r => {
      if ((r.status === RecordStatus.PAID || r.status === RecordStatus.COMPLETE) && (r.cluster || 'Unassigned') === clusterName && (r.date || 'Unknown Date') === date) {
        return { ...r, status: RecordStatus.VERIFIED, synced: false };
      }
      return r;
    });

    setRecords(updatedRecords);
    persistence.set('food_coop_data', JSON.stringify(updatedRecords));

    // 3. Sync to Backend
    // We update sequentially to ensure we can track success per record
    for (const r of awaitingClusterRecords) {
       const updated = { ...r, status: RecordStatus.VERIFIED };
       const success = await saveRecord(updated);
       if (success) {
          setRecords(prev => {
             const updatedList = prev.map(item => item.id === r.id ? { ...item, status: RecordStatus.VERIFIED, synced: true } : item);
             persistence.set('food_coop_data', JSON.stringify(updatedList));
             return updatedList;
          });
       }
    }

    alert(`Verification process completed for ${clusterName} on ${date}. Check the ledger for sync status.`);
  };

  const handleDeleteRecord = async (id: string) => {
    setRecords(prev => {
        const updated = prev.filter(r => r.id !== id);
        persistence.set('food_coop_data', JSON.stringify(updated));
        return updated;
    });
    try { await deleteRecord(id); } catch (e) { }
  };

  const handleToggleUserStatus = async (phone: string, currentStatus?: AccountStatus) => {
    const user = users.find(u => u.phone === phone);
    if (!user) return;
    const newStatus: AccountStatus = (currentStatus === 'ACTIVE') ? 'SUSPENDED' : 'ACTIVE';
    const updatedUser = { ...user, status: newStatus };
    setUsers(prev => {
      const updated = prev.map(u => u.phone === phone ? updatedUser : u);
      persistence.set('coop_users', JSON.stringify(updated));
      return updated;
    });
    await saveUser(updatedUser);
  };

  const handleDeleteUser = async (phone: string) => {
    if (!window.confirm(`Action required: Permanent deletion of user with phone: ${phone}. Continue?`)) return;
    setUsers(prev => {
        const updated = prev.filter(u => normalizePhone(u.phone) !== normalizePhone(phone));
        persistence.set('coop_users', JSON.stringify(updated));
        return updated;
    });
    try { await deleteUser(phone); } catch (e) { }
  };

  const handleLogout = async () => {
    // 1. Immediate UI Cleanup (Optimistic Logout)
    setAgentIdentity(null);
    persistence.remove('agent_session');
    setCurrentPortal('HOME');
    hasSyncedLegacyData.current = false;
    
    // 2. Perform Supabase Cleanup
    try {
      const { error } = await supabase.auth.signOut();
      if (error) console.warn("Logout warning:", error.message);
    } catch (e) {
      console.error("Logout critical error:", e);
    }
  };

  const handleGenerateReport = async () => {
    setIsGeneratingReport(true);
    try {
      const report = await analyzeSalesData(filteredRecords);
      setReportData(report);
      setIsReportOpen(true);
    } catch (e) {
      alert("Failed to generate report");
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const renderExportButtons = (showAiAudit: boolean = false) => (
    <div className="flex gap-2">
      {showAiAudit && (
        <button 
          type="button" 
          onClick={handleGenerateReport}
          disabled={isGeneratingReport || !isOnline}
          className={`${!isOnline ? 'bg-slate-300' : 'bg-purple-600 hover:bg-purple-700'} text-white px-6 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest transition-colors shadow-md flex items-center gap-2`}
        >
          {isGeneratingReport ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-robot"></i>}
          AI Audit
        </button>
      )}
      <button type="button" className="bg-slate-100 text-black px-6 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 transition-colors">Summary CSV</button>
      <button type="button" className="bg-black text-white px-6 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest shadow-xl hover:bg-slate-800 transition-colors"><i className="fas fa-download mr-2"></i> Detailed CSV</button>
    </div>
  );

  const WelcomeCard = (
    <div className="bg-white p-12 rounded-[3rem] shadow-none border-none flex flex-col md:flex-row gap-12 items-center h-full min-h-[400px]">
      <div className="flex-1 space-y-6">
        <h2 className="text-4xl font-black uppercase tracking-tight text-black leading-tight">WELCOME TO THE KPL FOOD COOPERATIVE MARKET</h2>
        <p className="text-slate-600 font-medium leading-relaxed">
          Our platform is designed to empower local farmers and consumers through a transparent, high-integrity marketplace. We leverage agroecological principles to ensure sustainable growth for our community.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigateToPortal('PRODUCTS')}
            className="bg-emerald-600 text-white px-7 py-4 rounded-2xl font-black uppercase text-[11px] tracking-widest shadow-xl hover:bg-emerald-700 transition-all flex items-center gap-2"
          >
            <i className="fas fa-shopping-basket"></i> Marketplace &amp; COP 31 Orders
          </button>
          {agentIdentity ? (
            <button type="button" onClick={() => navigateToPortal('MARKET')} className="bg-black text-white px-7 py-4 rounded-2xl font-black uppercase text-[11px] tracking-widest shadow-xl hover:bg-slate-800 transition-all">Explore Market</button>
          ) : (
            <button type="button" onClick={() => navigateToPortal('LOGIN')} className="bg-black text-white px-7 py-4 rounded-2xl font-black uppercase text-[11px] tracking-widest shadow-xl hover:bg-slate-800 transition-all">Member Login / Register</button>
          )}
          
          <button 
             type="button"
             onClick={() => setShowPublicSupplierStats(true)} 
             className="bg-white border-2 border-green-600 text-green-700 px-7 py-4 rounded-2xl font-black uppercase text-[11px] tracking-widest shadow-sm hover:bg-green-50 transition-all flex items-center gap-2"
          >
             <i className="fas fa-chart-pie"></i> Suppliers: Check Shares
          </button>
        </div>
      </div>
      <div className="flex-1 grid grid-cols-2 gap-4 w-full">
        <div className="bg-green-50 p-8 rounded-3xl border border-green-100 text-center">
          <p className="text-3xl font-black text-green-600">{combinedUsers.length}</p>
          <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Total Members</p>
        </div>
        <div className="bg-red-50 p-8 rounded-3xl border border-red-100 text-center">
          <p className="text-3xl font-black text-red-600">{records.length}</p>
          <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Completed Trades</p>
        </div>
        <div className="bg-slate-900 p-8 rounded-3xl border border-black text-center col-span-2">
          <p className="text-2xl font-black text-white">KSh {homeMetrics.clusterPerformance.reduce((a, b) => a + b[1].volume, 0).toLocaleString()}</p>
          <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Total Trade Volume</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col lg:flex-row">
      {agentIdentity && (
        <aside className="w-full lg:w-72 bg-white border-r border-slate-200 flex flex-col flex-shrink-0 z-40 relative lg:min-h-screen">
          <button
            type="button"
            onClick={navigateHome}
            title="Go to Homepage"
            className="p-8 border-b border-slate-100 hidden lg:flex items-center gap-4 text-left w-full hover:bg-slate-50 transition-colors cursor-pointer group"
          >
            <div className="bg-black w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform"><img src={APP_LOGO} alt="KPL Logo" className="w-7 h-7 object-contain" /></div>
            <div>
              <h1 className="text-xl font-black uppercase tracking-tighter leading-none text-black">KPL<br/><span className="text-green-600 text-[10px] tracking-[0.2em]">Market</span></h1>
            </div>
          </button>
          <div className="p-4 lg:p-6 lg:flex-1 lg:overflow-y-auto">
             <div className="text-[9px] font-black text-slate-400 uppercase tracking-[0.3em] mb-3 pl-4 hidden lg:block">Quick Pages</div>
             <div className="hidden lg:flex flex-col gap-1.5 mb-5">
               <button type="button" onClick={navigateHome} className={`w-full text-left px-5 py-3 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center gap-3 ${currentPortal === 'HOME' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 hover:bg-slate-50 hover:text-black'}`}>
                 <i className="fas fa-home w-4 text-center opacity-80"></i> Home
               </button>
               <button type="button" onClick={() => navigateToPortal('PRODUCTS')} className={`w-full text-left px-5 py-3 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center gap-3 ${currentPortal === 'PRODUCTS' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 hover:bg-slate-50 hover:text-black'}`}>
                 <i className="fas fa-shopping-basket w-4 text-center opacity-80"></i> Marketplace
               </button>
               <button type="button" onClick={() => navigateToPortal('GALLERY')} className={`w-full text-left px-5 py-3 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center gap-3 ${currentPortal === 'GALLERY' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 hover:bg-slate-50 hover:text-black'}`}>
                 <i className="fas fa-photo-film w-4 text-center opacity-80"></i> Gallery Portal
               </button>
             </div>
             <div className="text-[9px] font-black text-slate-400 uppercase tracking-[0.3em] mb-4 pl-4 hidden lg:block">Agent Menus</div>
             <nav className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 scrollbar-hide">
               {availablePortals.filter(p => !['HOME', 'ABOUT', 'CONTACT', 'NEWS', 'LOGIN', 'WEATHER', 'PRODUCTS', 'GALLERY'].includes(p)).map(p => {
                  if (p === 'MARKET') {
                    return (
                      <div key={p} className="relative">
                        <button type="button" onClick={(e) => { e.stopPropagation(); setCurrentPortal('MARKET'); setIsMarketMenuOpen(!isMarketMenuOpen); }} className={`w-full text-left px-5 py-4 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center justify-between ${currentPortal === 'MARKET' ? 'bg-black text-white shadow-xl shadow-black/10' : 'text-slate-500 hover:bg-slate-50 hover:text-black border border-transparent hover:border-slate-100'}`}>
                          <span className="flex items-center gap-3"><i className="fas fa-store w-4 text-center opacity-80"></i> Market</span>
                          <i className={`fas fa-chevron-down opacity-50 transition-transform ${isMarketMenuOpen ? 'rotate-180' : ''}`}></i>
                        </button>
                        {isMarketMenuOpen && (
                          <div className="mt-2 ml-4 border-l-2 border-slate-100 pl-3 space-y-2 animate-in fade-in duration-200">
                            <button type="button" onClick={() => { setCurrentPortal('MARKET'); setMarketView('SUPPLIER'); setIsMarketMenuOpen(false); }} className={`w-full text-left px-4 py-3 rounded-xl text-[9px] font-black uppercase tracking-widest transition-colors ${marketView === 'SUPPLIER' && currentPortal === 'MARKET' ? 'bg-green-50 text-green-700' : 'text-slate-400 hover:bg-slate-50 hover:text-black'}`}><i className="fas fa-seedling mr-2"></i> Supplier Portal</button>
                            <button type="button" onClick={() => { setCurrentPortal('MARKET'); setMarketView('SALES'); setIsMarketMenuOpen(false); }} className={`w-full text-left px-4 py-3 rounded-xl text-[9px] font-black uppercase tracking-widest transition-colors ${marketView === 'SALES' && currentPortal === 'MARKET' ? 'bg-green-50 text-green-700' : 'text-slate-400 hover:bg-slate-50 hover:text-black'}`}><i className="fas fa-shopping-cart mr-2"></i> Sales Portal</button>
                          </div>
                        )}
                      </div>
                    );
                  }
                  
                  if (p === 'SYSTEM' && !isSystemDev) return null;
                  const hasUnreadForum = p === 'FORUM' && forumPosts.length > 0 && forumPosts[0].id !== lastReadForumPost;
                  const label = p === 'FARM_DATA' ? 'FARM DATA' : p === 'MY_FARM' ? 'FARM DASHBOARD' : p === 'TABLE_BANKING' ? 'FOOD BANKING' : p === 'FOOD_BANK_VOUCHERS' ? 'MEN VOUCHERS' : p === 'COOP_RANKING' ? 'COOPS RANKING' : p === 'HOMESTEAD' ? 'HOMESTEADS REG.' : p;
                  const icon = p === 'FORMS' ? 'fa-clipboard-list' : p === 'FARM_DATA' ? 'fa-map' : p === 'TABLE_BANKING' ? 'fa-piggy-bank' : p === 'FOOD_BANK_VOUCHERS' ? 'fa-ticket-alt' : p === 'FORUM' ? 'fa-comments' : p === 'MY_FARM' ? 'fa-tractor' : p === 'COOP_RANKING' ? 'fa-trophy' : p === 'HOMESTEAD' ? 'fa-house-chimney-user' : p === 'FINANCE' ? 'fa-file-invoice-dollar' : p === 'AUDIT' ? 'fa-history' : p === 'BOARD' ? 'fa-users' : p === 'SYSTEM' ? 'fa-cogs' : p === 'VOUCHERS' ? 'fa-ticket-alt' : 'fa-circle';

                  return (
                    <button key={p} type="button" onClick={() => { setCurrentPortal(p); setIsMarketMenuOpen(false); }} className={`w-full text-left px-5 py-4 rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] transition-all flex items-center justify-between ${currentPortal === p ? 'bg-black text-white shadow-xl shadow-black/10' : 'text-slate-500 hover:bg-slate-50 hover:text-black border border-transparent hover:border-slate-100'}`}>
                      <span className="flex items-center gap-3"><i className={`fas ${icon} w-4 text-center opacity-80`}></i> {label}</span>
                      {hasUnreadForum && <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>}
                    </button>
                  );
               })}
             </nav>
          </div>
        </aside>
      )}

      <div className="flex-1 flex flex-col min-w-0" onClick={() => setIsMarketMenuOpen(false)}>
      <header className="bg-white text-black pt-6 pb-8 shadow-sm border-b border-slate-200 relative overflow-hidden z-20">
        <div className="container mx-auto px-6 lg:px-12 relative z-10 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5">
          <div className="flex items-center justify-between w-full lg:w-auto gap-4">
            <button
              type="button"
              onClick={navigateHome}
              title="Go to Homepage"
              className="flex items-center space-x-4 sm:space-x-5 text-left cursor-pointer group focus:outline-none"
            >
              <div className="bg-white w-14 h-14 sm:w-16 sm:h-16 rounded-3xl flex items-center justify-center border border-slate-100 shadow-sm overflow-hidden group-hover:border-emerald-400 group-hover:scale-105 transition-all shrink-0">
                <img src={APP_LOGO} alt="KPL Logo" className="w-9 h-9 sm:w-10 sm:h-10 object-contain" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight leading-none text-black group-hover:text-emerald-700 transition-colors">KPL Food Coop Market</h1>
                <div className="flex items-center space-x-2 mt-1.5"><span className="text-[9px] font-black uppercase tracking-[0.35em] italic">Connecting <span className="text-green-600">Producers</span> with <span className="text-red-600">Consumers</span></span></div>
                <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.3em] mt-1.5">{agentIdentity ? (isSystemDev ? 'Master Node Access' : `${agentIdentity.cluster} Food Coop`) : 'Guest Hub Access'}</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest shrink-0"
              aria-label="Toggle Homepage Menu"
            >
              <i className={`fas ${isMobileMenuOpen ? 'fa-times' : 'fa-bars'} text-sm`}></i>
              <span>Menu</span>
            </button>
          </div>

          <div className="flex flex-col items-stretch lg:items-end gap-3 w-full lg:w-auto">
            {agentIdentity ? (
              <div className={`bg-slate-50 px-5 py-3.5 rounded-3xl border border-slate-100 text-right w-full lg:w-auto shadow-sm flex items-center justify-between lg:justify-end space-x-5 ${!isOnline || pendingSyncCount > 0 ? 'border-red-200 bg-red-50' : ''}`}>
                   <div className="text-left lg:text-right">
                     <p className={`text-[9px] font-black uppercase tracking-[0.2em] ${!isOnline || pendingSyncCount > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                       {isOnline ? (pendingSyncCount > 0 ? `${pendingSyncCount} PENDING SYNC` : 'Network Sync v1.2') : 'OFFLINE MODE'}
                     </p>
                     <p className="text-[10px] font-bold text-black">
                       {isSyncing ? 'Syncing...' : (!isOnline ? 'Queued' : (lastSyncTime?.toLocaleTimeString() || 'Connected'))}
                     </p>
                   </div>
                   <div className="flex items-center gap-2">
                     {pendingSyncCount > 0 && isOnline && !isSyncing && (
                       <button 
                         type="button"
                         onClick={() => syncPendingData(true)}
                         className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center hover:bg-red-700 transition-all shadow-lg animate-pulse"
                         title="Sync Pending Data"
                       >
                         <i className="fas fa-sync-alt text-xs"></i>
                       </button>
                     )}
                     <button 
                       type="button" 
                       onClick={handleLogout} 
                       title="Sign Out"
                       className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center hover:bg-red-600 hover:text-white transition-all border border-red-100 cursor-pointer"
                     >
                       <i className="fas fa-power-off text-sm"></i>
                     </button>
                   </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-2.5">
                <button type="button" onClick={() => navigateToPortal('PRODUCTS')} className="bg-emerald-600 text-white px-5 py-3.5 rounded-2xl font-black uppercase text-[10px] tracking-widest shadow-md hover:bg-emerald-700 transition-all flex items-center gap-2">
                  <i className="fas fa-shopping-basket"></i> COP 31 Orders
                </button>
                <button type="button" onClick={() => navigateToPortal('LOGIN')} className="bg-black text-white px-6 py-3.5 rounded-2xl font-black uppercase text-[10px] tracking-widest shadow-xl hover:bg-slate-800 transition-all flex items-center gap-2">
                  <i className="fas fa-user-shield"></i> Member Login
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Complete Primary Homepage Navigation Menu */}
        <div className={`container mx-auto px-6 lg:px-12 mt-5 relative z-10 ${isMobileMenuOpen ? 'block' : 'hidden lg:block'}`}>
          <nav className="flex flex-wrap items-center gap-2 bg-slate-50/90 p-2 rounded-2xl border border-slate-200/80">
            {[
              { id: 'HOME' as PortalType, label: 'Home', icon: 'fa-home' },
              { id: 'PRODUCTS' as PortalType, label: 'Marketplace', icon: 'fa-shopping-basket', badge: 'COP 31' },
              { id: 'GALLERY' as PortalType, label: 'Gallery', icon: 'fa-photo-film' },
              { id: 'MY_FARM' as PortalType, label: 'Farm Dashboard', icon: 'fa-tractor' },
              { id: 'HOMESTEAD' as PortalType, label: 'Homesteads Reg.', icon: 'fa-house-chimney-user' },
              { id: 'COOP_RANKING' as PortalType, label: 'Coops Ranking', icon: 'fa-trophy' },
              { id: 'WEATHER' as PortalType, label: 'Agro-Weather', icon: 'fa-cloud-sun-rain' },
              { id: 'NEWS' as PortalType, label: 'News', icon: 'fa-newspaper' },
              { id: 'ABOUT' as PortalType, label: 'About Us', icon: 'fa-circle-info' },
              { id: 'CONTACT' as PortalType, label: 'Contact Us', icon: 'fa-envelope' }
            ].map((item) => {
              const isActive = currentPortal === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToPortal(item.id)}
                  className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                    isActive
                      ? 'bg-black text-white shadow-md'
                      : 'bg-white text-slate-600 hover:text-black hover:bg-slate-100 border border-slate-200/70'
                  }`}
                >
                  <i className={`fas ${item.icon} text-[11px] ${isActive ? 'text-emerald-400' : 'text-emerald-600'}`}></i>
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className={`text-[8px] px-1.5 py-0.5 rounded-full font-black ${
                      isActive ? 'bg-emerald-500 text-white' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
            {!agentIdentity && (
              <button
                type="button"
                onClick={() => navigateToPortal('LOGIN')}
                className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 ml-auto ${
                  currentPortal === 'LOGIN'
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-600 hover:text-white border border-emerald-200'
                }`}
              >
                <i className="fas fa-sign-in-alt text-[11px]"></i>
                <span>Login / Sign Up</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="container mx-auto px-6 lg:px-12 -mt-8 relative z-20 space-y-12 pb-20" onClick={() => setIsMarketMenuOpen(false)}>
        {showPublicSupplierStats && (
           <PublicSupplierStats onBack={() => setShowPublicSupplierStats(false)} />
        )}

        {currentPortal === 'LOGIN' && !agentIdentity && (
          <LoginPage onLoginSuccess={handleLoginSuccess} foodCoops={dynamicClusters} />
        )}

        {currentPortal === 'INVITE' && agentIdentity && (
          <div className="space-y-12 animate-in fade-in duration-300">
             <AdminInvite foodCoops={dynamicClusters} />
          </div>
        )}

        {currentPortal === 'HOMESTEAD' && (
          <div className="space-y-12 animate-in fade-in duration-300">
            <HomesteadRegistration 
              agentIdentity={agentIdentity} 
              clusters={dynamicClusters} 
              users={combinedUsers} 
              onSuccess={() => {}} 
            />
          </div>
        )}

        {currentPortal === 'HOME' && (
          <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Main Hero Carousel - Welcome + News */}
            <HeroCarousel 
               welcomeCard={WelcomeCard} 
               newsArticles={newsArticles} 
               onReadNews={handleOpenNews} 
            />

            {/* Homepage Quick Portal Menu */}
            <div className="bg-white rounded-[2rem] p-6 sm:p-8 border border-slate-200/80 shadow-sm">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-[0.25em] text-slate-400">Quick Portal Directory</h3>
                  <p className="text-lg font-black text-slate-900 tracking-tight mt-0.5">Explore All KPL Services &amp; Food Coops</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
                {[
                  { id: 'PRODUCTS' as PortalType, title: 'Marketplace', subtitle: 'All 53+ Coops & COP 31', icon: 'fa-shopping-basket', color: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:border-emerald-400' },
                  { id: 'GALLERY' as PortalType, title: 'Gallery Portal', subtitle: 'Photos, Clips & YouTube', icon: 'fa-photo-film', color: 'bg-rose-50 text-rose-700 border-rose-200 hover:border-rose-400' },
                  { id: 'MY_FARM' as PortalType, title: 'Farm Dashboard', subtitle: 'Crop Calendar & Plan', icon: 'fa-tractor', color: 'bg-green-50 text-green-700 border-green-200 hover:border-green-400' },
                  { id: 'HOMESTEAD' as PortalType, title: 'Homesteads Reg.', subtitle: 'Register Household', icon: 'fa-house-chimney-user', color: 'bg-amber-50 text-amber-700 border-amber-200 hover:border-amber-400' },
                  { id: 'WEATHER' as PortalType, title: 'Agro-Weather', subtitle: 'Forecasts & Advice', icon: 'fa-cloud-sun-rain', color: 'bg-sky-50 text-sky-700 border-sky-200 hover:border-sky-400' },
                  { id: 'COOP_RANKING' as PortalType, title: 'Coops Ranking', subtitle: 'National Leaderboard', icon: 'fa-trophy', color: 'bg-purple-50 text-purple-700 border-purple-200 hover:border-purple-400' },
                  { id: (agentIdentity ? 'MARKET' : 'NEWS') as PortalType, title: agentIdentity ? 'Market Portal' : 'KPL News', subtitle: agentIdentity ? 'Sales & Suppliers' : 'Stories & Events', icon: agentIdentity ? 'fa-store' : 'fa-newspaper', color: 'bg-slate-100 text-slate-800 border-slate-200 hover:border-slate-400' }
                ].map((tile) => (
                  <button
                    key={tile.title}
                    type="button"
                    onClick={() => navigateToPortal(tile.id)}
                    className={`p-4 rounded-2xl border text-left transition-all active:scale-95 flex flex-col justify-between gap-2.5 ${tile.color}`}
                  >
                    <i className={`fas ${tile.icon} text-lg`}></i>
                    <div>
                      <p className="text-xs font-black uppercase tracking-wider">{tile.title}</p>
                      <p className="text-[10px] font-bold opacity-80 mt-0.5">{tile.subtitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Weather Ticker Carousel */}
            <WeatherCarousel />

            {/* Available Products */}
            <AvailableProducts produceListings={produceListings} onViewAll={() => setCurrentPortal('PRODUCTS')} onOrderNow={handleOrderNow} />

            {/* Leaderboard */}
            <div className="space-y-4">
              <Leaderboard clusterPerformance={homeMetrics.clusterPerformance} />
              <div className="flex justify-center">
                <button 
                  onClick={() => setCurrentPortal('COOP_RANKING')}
                  className="bg-emerald-50 text-emerald-600 hover:bg-emerald-600 hover:text-white px-8 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all shadow-sm"
                >
                  View Full Food Coops Ranking
                </button>
              </div>
            </div>

            {/* Partners Section */}
            <div className="bg-white rounded-[2.5rem] p-12 shadow-xl border border-slate-100 flex flex-col items-center">
              <h3 className="text-xl font-black uppercase tracking-widest mb-12 text-slate-800 text-center">Our Partners in Agroecology Data</h3>
              <div className="flex flex-wrap justify-center gap-16 items-center w-full max-w-4xl mx-auto">
                <div className="text-center group flex-1 min-w-[200px]">
                  <div className="w-40 h-20 bg-white rounded-xl flex items-center justify-center mx-auto mb-4 border border-slate-100 group-hover:border-blue-500 group-hover:shadow-lg group-hover:-translate-y-2 transition-all duration-300 px-4">
                     <img src="https://dataspace.copernicus.eu/themes/custom/copernicus/logonew.svg" alt="Copernicus Data Space Ecosystem" className="max-h-full max-w-full object-contain transition-all duration-300" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  </div>
                  <h4 className="font-black text-sm text-slate-700 tracking-wide">Copernicus (CDSE) / openEO</h4>
                </div>
                <div className="text-center group flex-1 min-w-[200px]">
                   <div className="w-40 h-20 bg-white rounded-xl flex items-center justify-center mx-auto mb-4 border border-slate-100 group-hover:border-emerald-500 group-hover:shadow-lg group-hover:-translate-y-2 transition-all duration-300 px-4">
                     <img src="https://www.rcmrd.org/images/rcmrd-logo.png" alt="RCMRD Logo" className="max-h-full max-w-full object-contain transition-all duration-300" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  </div>
                  <h4 className="font-black text-sm text-slate-700 tracking-wide">RCMRD</h4>
                </div>
                <div className="text-center group flex-1 min-w-[200px]">
                   <div className="w-40 h-20 bg-white rounded-xl flex items-center justify-center mx-auto mb-4 border border-slate-100 group-hover:border-amber-500 group-hover:shadow-lg group-hover:-translate-y-2 transition-all duration-300 px-4">
                     <img src="https://isric.euwest01.umbraco.io//media/sbeastdv/logo.svg" alt="SoilGrids Logo" className="max-h-full max-w-full object-contain transition-all duration-300" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  </div>
                  <h4 className="font-black text-sm text-slate-700 tracking-wide">SoilGrids</h4>
                </div>
              </div>
            </div>

            {/* About Us Carousel - Only visible when NOT logged in */}
            {!agentIdentity && <AboutUsCarousel />}

            {agentIdentity && <AuditLogTable onEdit={handleEditRecord} data={records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && isJulyOnwards(r.date)).slice(0, 10)} title="Latest Global Activity" isSystemDev={isSystemDev} agentIdentity={agentIdentity} currentPortal={currentPortal} marketView={marketView} handleDeleteRecord={handleDeleteRecord} />}
          </div>
        )}

        {currentPortal === 'PRODUCTS' && (
          <div className="space-y-12">
            <ProductsPage
              produceListings={produceListings}
              foodCoops={dynamicClusters}
              onOrderNow={handleOrderNow}
              onOrderCustom={handleOrderCustom}
            />
            {agentIdentity && (
              <OrdersDashboard
                orders={marketOrders}
                produceListings={produceListings}
                agentIdentity={agentIdentity}
                clusters={dynamicClusters}
                onCreateOrder={handleCreateDirectOrder}
                onFulfillOrder={handleFulfillOrderDirect}
                onDeleteOrder={handleClearTestOrder}
                title="My Orders & Counter COP 31 Tracker"
              />
            )}
          </div>
        )}

        {currentPortal === 'NEWS' && (
          <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex justify-between items-center flex-col md:flex-row gap-4">
              <h2 className="text-3xl font-black uppercase tracking-tight text-black text-center md:text-left">Cooperative News & Updates</h2>
              {canManageNews && !isCreatingNews && !editingNewsArticle && (
                <button 
                  onClick={() => setIsCreatingNews(true)}
                  className="bg-black text-white px-6 py-3 rounded-2xl font-black uppercase text-[11px] tracking-widest shadow-xl hover:bg-slate-800 transition-all"
                >
                  <i className="fas fa-plus mr-2"></i> Create Post
                </button>
              )}
            </div>
            
            {isCreatingNews || editingNewsArticle ? (
              <CreateNewsForm 
                onCancel={() => {
                  setIsCreatingNews(false);
                  setEditingNewsArticle(null);
                }}
                initialData={editingNewsArticle || undefined}
                onSubmit={async (article) => {
                  const submitArticle: NewsArticle = {
                    ...article,
                    id: editingNewsArticle ? editingNewsArticle.id : `news-${Date.now()}`,
                    date: editingNewsArticle ? editingNewsArticle.date : new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                  };
                  
                  setNewsArticles(prev => {
                    let updated = [...prev];
                    if (editingNewsArticle) {
                      updated = updated.map(a => a.id === submitArticle.id ? submitArticle : a);
                    } else {
                      updated = [submitArticle, ...updated];
                    }
                    persistence.set('food_coop_news', JSON.stringify(updated));
                    return updated;
                  });
                  
                  setIsCreatingNews(false);
                  setEditingNewsArticle(null);
                  
                  // Sync to cloud
                  try {
                    await saveNewsArticle(submitArticle);
                  } catch (e) {
                    console.error("Failed to sync news article", e);
                  }
                }}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {newsArticles.map(article => (
                <div 
                  key={article.id} 
                  onClick={() => handleOpenNews(article)}
                  className="bg-white rounded-3xl overflow-hidden shadow-lg border border-slate-100 flex flex-col cursor-pointer group hover:shadow-2xl transition-all hover:scale-[1.02]"
                >
                  <div className="h-56 bg-slate-200 relative overflow-hidden">
                    <img src={article.image} alt={article.title} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                    <div className="absolute top-4 left-4 bg-black/70 backdrop-blur-md px-3 py-1 rounded-full border border-white/20">
                      <span className="text-[9px] font-black text-white uppercase tracking-widest">{article.category}</span>
                    </div>
                  </div>
                  <div className="p-8 flex-1 flex flex-col justify-between">
                    <div className="space-y-4">
                      <div className="flex justify-between items-start">
                         <h3 className="text-xl font-black text-black leading-tight group-hover:text-green-600 transition-colors">{article.title}</h3>
                      </div>
                      <p className="text-sm text-slate-500 leading-relaxed line-clamp-3">{article.summary}</p>
                    </div>
                    <div className="mt-8 pt-6 border-t border-slate-50 flex justify-between items-center">
                       <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                             <i className="fas fa-user-circle text-2xl"></i>
                          </div>
                          <div>
                            <p className="text-[9px] font-black uppercase text-black">{article.author}</p>
                            <p className="text-[8px] font-bold text-slate-400">{article.date}</p>
                          </div>
                       </div>
                       <span className="text-[9px] font-black uppercase text-slate-300 group-hover:text-green-500 transition-colors tracking-widest">Read Story <i className="fas fa-arrow-right ml-1"></i></span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
        )}

        {currentPortal === 'WEATHER' && (
          <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="text-center max-w-2xl mx-auto space-y-4">
               <div className="w-16 h-16 bg-blue-50 rounded-3xl flex items-center justify-center mx-auto text-blue-500 shadow-sm border border-blue-100">
                  <i className="fas fa-cloud-sun-rain text-2xl"></i>
               </div>
               <h2 className="text-3xl font-black uppercase tracking-tight text-black">Agro-Weather Department</h2>
               <p className="text-slate-500 font-medium leading-relaxed">
                 Access real-time hyperlocal weather data for all our agricultural food coops. This department provides essential climate insights to help farmers plan sowing, harvesting, and fertilizer application effectively.
               </p>
            </div>
            
            <WeatherWidget defaultCluster={agentIdentity?.cluster && agentIdentity.cluster !== '-' ? agentIdentity.cluster : 'Mariwa'} clusters={dynamicClusters} />
          </div>
        )}

        {currentPortal === 'ABOUT' && (
          <AboutUsPage currentUser={agentIdentity} />
        )}

        {currentPortal === 'CONTACT' && (
          <div className="space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white p-12 rounded-[3rem] shadow-xl border border-slate-100 max-w-4xl mx-auto space-y-12">
              
              <div className="space-y-8">
                <h2 className="text-3xl font-black uppercase tracking-tight text-black text-center">Get in Touch</h2>
                <div className="flex flex-col md:flex-row justify-center gap-8">
                   <div className="flex items-center gap-4 bg-slate-50 p-6 rounded-2xl border border-slate-100">
                    <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-red-600 border border-slate-100 shadow-sm"><i className="fas fa-envelope"></i></div>
                    <div>
                      <p className="text-[9px] font-black uppercase text-slate-400 tracking-widest">Email Support</p>
                      <p className="text-sm font-black text-black">info@kplfoodcoopmarket.co.ke</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Contact Form - Moved Here */}
              <div className="bg-slate-50 rounded-[2.5rem] p-8 md:p-12 border border-slate-100 relative overflow-hidden">
                 <div className="absolute top-0 right-0 p-12 opacity-5 pointer-events-none">
                    <i className="fas fa-envelope-open-text text-9xl text-slate-300"></i>
                 </div>
                 <div className="text-center mb-8 relative z-10">
                    <h3 className="text-2xl font-black text-black uppercase tracking-tight">Contact The Team</h3>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-2">Partnerships • Support • Inquiries</p>
                 </div>
                 
                 <form className="max-w-lg mx-auto space-y-5 relative z-10" onSubmit={(e) => {
                    e.preventDefault();
                    // Mock submission
                    const form = e.currentTarget;
                    const btn = form.querySelector('button');
                    if(btn) {
                        const originalText = btn.innerHTML;
                        btn.innerHTML = '<i class="fas fa-check"></i> Sent Successfully';
                        btn.classList.remove('bg-black', 'hover:bg-slate-800');
                        btn.classList.add('bg-green-600', 'hover:bg-green-700');
                        setTimeout(() => {
                           alert("Thank you! Your message has been received.");
                           form.reset();
                           btn.innerHTML = originalText;
                           btn.classList.add('bg-black', 'hover:bg-slate-800');
                           btn.classList.remove('bg-green-600', 'hover:bg-green-700');
                        }, 500);
                    }
                 }}>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div>
                         <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-3 mb-2 block">Your Name</label>
                         <input required type="text" placeholder="Enter Full Name" className="w-full bg-white border border-slate-200 rounded-2xl px-5 py-4 font-bold text-black outline-none focus:border-green-500 focus:ring-4 focus:ring-green-500/10 transition-all text-sm shadow-sm" />
                      </div>
                      <div>
                         <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-3 mb-2 block">Contact Info</label>
                         <input required type="text" placeholder="Email or Phone" className="w-full bg-white border border-slate-200 rounded-2xl px-5 py-4 font-bold text-black outline-none focus:border-green-500 focus:ring-4 focus:ring-green-500/10 transition-all text-sm shadow-sm" />
                      </div>
                    </div>
                    
                    <div>
                       <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-3 mb-2 block">Your Message</label>
                       <textarea required placeholder="How can we help you today?" className="w-full bg-white border border-slate-200 rounded-2xl px-5 py-4 font-bold text-black outline-none focus:border-green-500 focus:ring-4 focus:ring-green-500/10 transition-all text-sm shadow-sm min-h-[140px] resize-none leading-relaxed"></textarea>
                    </div>

                    <div className="pt-2">
                      <button type="submit" className="w-full bg-black hover:bg-slate-800 text-white py-4 rounded-2xl font-black uppercase text-[11px] tracking-[0.2em] shadow-xl transition-all active:scale-95 flex items-center justify-center gap-2">
                         <i className="fas fa-paper-plane"></i> Send Message
                      </button>
                    </div>
                 </form>
              </div>

            </div>
          </div>
        )}

        {currentPortal === 'FORUM' && agentIdentity && (
           <Forum currentUser={agentIdentity} posts={forumPosts} onPostsUpdated={loadCloudData} />
        )}

        {currentPortal === 'MY_FARM' && !agentIdentity && (
          <div className="flex h-[50vh] items-center justify-center animate-in fade-in duration-300 w-full">
             <div className="text-center space-y-6">
                <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center mx-auto">
                   <i className="fas fa-lock text-3xl text-slate-400"></i>
                </div>
                <h2 className="text-3xl font-black text-slate-800">Member Access Required</h2>
                <p className="text-slate-500 max-w-md mx-auto">Please login to view and organize your Farm Dashboard.</p>
                <button onClick={() => setCurrentPortal('LOGIN')} className="px-8 py-4 bg-black text-white rounded-2xl font-black uppercase tracking-widest text-[11px] shadow-xl hover:bg-slate-800 transition-colors">Login Now</button>
             </div>
          </div>
        )}

        {currentPortal === 'MY_FARM' && agentIdentity && (
           <FarmerDashboard 
             agentIdentity={agentIdentity} 
             farmFormsData={farmFormsData} 
             dynamicClusters={dynamicClusters} 
             users={combinedUsers}
             onIdentityUpdate={(identity) => {
               setAgentIdentity(identity);
               persistence.set('agent_session', JSON.stringify(identity));
             }}
           />
        )}

        {currentPortal === 'MARKET' && agentIdentity && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="flex flex-col sm:flex-row gap-4 bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
                <button type="button" onClick={() => setMarketView('SUPPLIER')} className={`flex-1 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${marketView === 'SUPPLIER' ? 'bg-black text-white shadow-lg' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'}`}><i className="fas fa-seedling"></i> Supplier Portal</button>
                <button type="button" onClick={() => setMarketView('SALES')} className={`flex-1 py-4 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${marketView === 'SALES' ? 'bg-black text-white shadow-lg' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'}`}><i className="fas fa-shopping-cart"></i> Sales Portal</button>
            </div>
            {marketView === 'SALES' && (
              <>
                <OrdersDashboard
                  orders={marketOrders}
                  produceListings={produceListings}
                  agentIdentity={agentIdentity}
                  clusters={dynamicClusters}
                  onCreateOrder={handleCreateDirectOrder}
                  onFulfillOrder={handleFulfillOrderDirect}
                  onDeleteOrder={handleClearTestOrder}
                />
                {agentIdentity.role !== SystemRole.SUPPLIER && <SaleForm clusters={dynamicClusters} produceListings={produceListings} agentCluster={agentIdentity.cluster} userRole={agentIdentity.role} agentPhone={agentIdentity.phone} onSubmit={handleAddRecord} initialData={fulfillmentData || undefined} />}
                <AuditLogTable onEdit={handleEditRecord} data={records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && isJulyOnwards(r.date))} title="Universal Ledger" isSystemDev={isSystemDev} agentIdentity={agentIdentity} currentPortal={currentPortal} marketView={marketView} handleDeleteRecord={handleDeleteRecord} />
              </>
            )}
            {marketView === 'SUPPLIER' && (
              <div className="space-y-12">
                {agentIdentity.role !== SystemRole.FINANCE_OFFICER && agentIdentity.role !== SystemRole.AUDITOR && (
                  <ProduceForm 
                    userRole={agentIdentity.role} 
                    agentCluster={agentIdentity.cluster}
                    clusters={dynamicClusters}
                    agentPhone={agentIdentity.phone}
                    defaultSupplierName={agentIdentity.role === SystemRole.SUPPLIER ? agentIdentity.name : undefined} 
                    defaultSupplierPhone={agentIdentity.role === SystemRole.SUPPLIER ? agentIdentity.phone : undefined} 
                    onSubmit={handleAddProduce} 
                    initialData={produceInitialData}
                  />
                )}
                <div className="bg-white p-10 rounded-[2.5rem] border border-slate-200 shadow-xl overflow-hidden relative"><div className="absolute top-0 right-0 p-8 opacity-5"><i className="fas fa-warehouse text-8xl text-black"></i></div><h3 className="text-sm font-black text-black uppercase tracking-widest mb-8">Available Products Repository</h3><div className="overflow-x-auto"><table className="w-full text-left"><thead className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-4"><tr><th className="pb-4">Date Posted</th><th className="pb-4">Supplier Identity</th><th className="pb-4">Food Coop</th><th className="pb-4">Commodity</th><th className="pb-4">Qty Available</th><th className="pb-4">Asking Price</th><th className="pb-4 text-right">Action</th></tr></thead><tbody className="divide-y">
                  {produceListings.map(p => (
                    <tr key={p.id} className="hover:bg-slate-50/50 transition-colors"><td className="py-6"><span className="text-[10px] font-bold text-slate-400 uppercase">{p.date || 'N/A'}</span></td><td className="py-6"><p className="text-[11px] font-black uppercase text-black">{p.supplierName || 'Anonymous'}</p><p className="text-[9px] text-slate-400 font-mono">{p.supplierPhone || 'N/A'}</p></td><td className="py-6"><span className="text-[10px] font-bold text-slate-500 uppercase">{p.cluster || 'N/A'}</span></td><td className="py-6"><div className="flex items-center gap-3">{p.images && p.images.length > 0 && <img src={p.images[0]} alt="" className="w-8 h-8 rounded-lg object-cover border border-slate-200" />}<p className="text-[11px] font-black uppercase text-green-600">{p.cropType || 'Other'}</p></div></td><td className="py-6"><p className="text-[11px] font-black text-slate-700">{p.unitsAvailable} {p.unitType}</p></td><td className="py-6"><p className="text-[11px] font-black text-black">KSh {p.sellingPrice.toLocaleString()} / {p.unitType}</p></td><td className="py-6 text-right"><div className="flex items-center justify-end gap-3">
                      {(isPrivilegedRole(agentIdentity) || agentIdentity.role === SystemRole.SALES_AGENT || (agentIdentity.role === SystemRole.SUPPLIER && normalizePhone(agentIdentity.phone) === normalizePhone(p.supplierPhone))) && (
                        <>
                          <button type="button" onClick={() => handleEditProduce(p)} className="text-blue-500 hover:text-blue-700 transition-all p-2 bg-blue-50 hover:bg-blue-100 rounded-xl">
                            <i className="fas fa-pen text-[12px]"></i>
                          </button>
                          <button type="button" onClick={() => {
                            const input = window.prompt(`Enter new stock quantity for ${p.cropType} (Available: ${p.unitsAvailable} ${p.unitType})`, String(p.unitsAvailable));
                            if (input !== null) {
                              const val = parseFloat(input);
                              if (!isNaN(val)) handleUpdateProduceStock(p.id, val);
                            }
                          }} className="text-blue-500 hover:text-blue-700 transition-all p-2 bg-blue-50 hover:bg-blue-100 rounded-xl flex items-center gap-1.5 px-3">
                            <i className="fas fa-boxes-stacked text-[12px]"></i>
                            <span className="text-[9px] font-black uppercase tracking-tighter">Update Stock</span>
                          </button>
                          <button type="button" onClick={(e) => { e.stopPropagation(); handleDeleteProduce(p.id); }} className="text-red-400 hover:text-red-700 transition-all p-2 bg-red-50 hover:bg-red-100 rounded-xl">
                            <i className="fas fa-trash-can text-[14px]"></i>
                          </button>
                        </>
                      )}
                      <span className="text-[8px] font-black uppercase text-green-500 bg-green-50 px-3 py-1 rounded-full border border-green-100">Live Listing</span>
                    </div></td></tr>
                  ))}
                </tbody></table></div></div>
              </div>
            )}
          </div>
        )}

        {currentPortal === 'FINANCE' && agentIdentity && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="bg-white p-10 rounded-[2.5rem] border border-slate-200 shadow-xl">
              <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
                <div>
                   <h3 className="text-sm font-black text-black uppercase tracking-tighter border-l-4 border-red-600 pl-4">Weekly Food Coop Remittances</h3>
                   <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1 ml-5">Approve Total Commission per Food Coop</p>
                </div>
                {renderExportButtons(false)}
              </div>
              
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {(() => {
                   // Group Pending Records by Cluster AND Date
                   const pending = records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && (r.status === RecordStatus.DRAFT || r.status === RecordStatus.PENDING) && isJulyOnwards(r.date));
                   if (pending.length === 0) {
                     return (
                       <div className="col-span-full py-12 text-center text-slate-400">
                         <i className="fas fa-check-circle text-4xl mb-4 text-green-100"></i>
                         <p className="text-[10px] font-black uppercase tracking-widest">All Remittances Cleared</p>
                       </div>
                     );
                   }

                   const groups = pending.reduce((acc, r) => {
                     const key = `${r.cluster || 'Unassigned'}|${r.date || 'Unknown Date'}`;
                     if (!acc[key]) acc[key] = [];
                     acc[key].push(r);
                     return acc;
                   }, {} as Record<string, SaleRecord[]>);
                   
                   return Object.entries(groups).map(([key, clusterRecs]) => {
                      const [clusterName, date] = key.split('|');
                      const totalComm = clusterRecs.reduce((sum, r) => sum + Number(r.coopProfit), 0);
                      const totalSales = clusterRecs.reduce((sum, r) => sum + Number(r.totalSale), 0);
                      const txCount = clusterRecs.length;

                      return (
                        <div key={key} className="bg-slate-50 rounded-[2rem] p-8 border border-slate-100 hover:shadow-lg transition-all relative overflow-hidden group">
                           <div className="absolute top-0 right-0 p-6 opacity-5">
                              <i className="fas fa-coins text-8xl text-black"></i>
                           </div>
                           
                           <div className="relative z-10">
                              <div className="flex justify-between items-start mb-6">
                                 <div>
                                    <span className="px-3 py-1 bg-white border border-slate-200 rounded-full text-[9px] font-black uppercase tracking-widest text-slate-500 mb-2 inline-block">
                                      {clusterName} • {date}
                                    </span>
                                    <h4 className="text-3xl font-black text-black">KSh {totalComm.toLocaleString()}</h4>
                                    <p className="text-[10px] font-black text-green-600 uppercase tracking-widest">Commission Due</p>
                                 </div>
                                 <div className="text-right">
                                    <p className="text-2xl font-black text-slate-300">{txCount}</p>
                                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Orders</p>
                                 </div>
                              </div>
                              
                              <div className="mb-8">
                                 <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest flex justify-between">
                                   <span>Total Sales Volume</span>
                                   <span className="text-slate-600">KSh {totalSales.toLocaleString()}</span>
                                 </p>
                                 <div className="w-full bg-slate-200 h-1 mt-2 rounded-full overflow-hidden">
                                   <div className="bg-green-500 h-full w-[10%]"></div>
                                 </div>
                                 <p className="text-[8px] text-slate-400 mt-1 text-right">10% Margin</p>
                              </div>

                              <button 
                                onClick={() => handleConfirmClusterRemittance(clusterName, date)}
                                className="w-full bg-black text-white py-4 rounded-xl font-black uppercase text-[10px] tracking-widest shadow-xl hover:bg-green-600 transition-all flex items-center justify-center gap-2"
                              >
                                <i className="fas fa-check-double"></i> Confirm Remittance
                              </button>
                           </div>
                        </div>
                      );
                   });
                })()}
              </div>
            </div>
            <OrdersDashboard
              orders={marketOrders}
              produceListings={produceListings}
              agentIdentity={agentIdentity}
              clusters={dynamicClusters}
              onCreateOrder={handleCreateDirectOrder}
              onFulfillOrder={handleFulfillOrderDirect}
              onDeleteOrder={handleClearTestOrder}
              title="All Market & Counter COP 31 Orders Summary"
            />
            <AuditLogTable onEdit={handleEditRecord} data={records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && (r.status === RecordStatus.DRAFT || r.status === RecordStatus.PENDING) && isJulyOnwards(r.date))} title="Fulfilled Orders Ledger" groupBy="cluster_and_date" isSystemDev={isSystemDev} agentIdentity={agentIdentity} currentPortal={currentPortal} marketView={marketView} handleDeleteRecord={handleDeleteRecord} />
          </div>
        )}

        {currentPortal === 'AUDIT' && agentIdentity && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="bg-white p-10 rounded-[2.5rem] border border-slate-200 shadow-xl">
              <div className="flex flex-col md:flex-row justify-between items-center mb-8 gap-4">
                <h3 className="text-sm font-black text-black uppercase tracking-tighter border-l-4 border-black pl-4">Awaiting Approval & Verification</h3>
                {renderExportButtons(false)}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {(() => {
                   // Group Pending Records by Cluster AND Date
                   const awaiting = records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && (r.status === RecordStatus.PAID || r.status === RecordStatus.COMPLETE) && isJulyOnwards(r.date));
                   if (awaiting.length === 0) {
                     return (
                       <div className="col-span-full py-12 text-center text-slate-400">
                         <i className="fas fa-check-circle text-4xl mb-4 text-green-100"></i>
                         <p className="text-[10px] font-black uppercase tracking-widest">All Records Verified</p>
                       </div>
                     );
                   }

                   const groups = awaiting.reduce((acc, r) => {
                     const key = `${r.cluster || 'Unassigned'}|${r.date || 'Unknown Date'}`;
                     if (!acc[key]) acc[key] = [];
                     acc[key].push(r);
                     return acc;
                   }, {} as Record<string, SaleRecord[]>);
                   
                   return Object.entries(groups).map(([key, clusterRecs]) => {
                      const [clusterName, date] = key.split('|');
                      const totalComm = clusterRecs.reduce((sum, r) => sum + Number(r.coopProfit), 0);
                      const totalSales = clusterRecs.reduce((sum, r) => sum + Number(r.totalSale), 0);
                      const txCount = clusterRecs.length;

                      return (
                        <div key={key} className="bg-slate-50 rounded-[2rem] p-8 border border-slate-100 hover:shadow-lg transition-all relative overflow-hidden group">
                           <div className="absolute top-0 right-0 p-6 opacity-5">
                              <i className="fas fa-stamp text-8xl text-black"></i>
                           </div>
                           
                           <div className="relative z-10">
                              <div className="flex justify-between items-start mb-6">
                                 <div>
                                    <span className="px-3 py-1 bg-white border border-slate-200 rounded-full text-[9px] font-black uppercase tracking-widest text-slate-500 mb-2 inline-block">
                                      {clusterName} • {date}
                                    </span>
                                    <h4 className="text-3xl font-black text-black">KSh {totalComm.toLocaleString()}</h4>
                                    <p className="text-[10px] font-black text-green-600 uppercase tracking-widest">Commission Verified</p>
                                 </div>
                                 <div className="text-right">
                                    <p className="text-2xl font-black text-slate-300">{txCount}</p>
                                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest">Orders</p>
                                 </div>
                              </div>
                              
                              <div className="mb-8">
                                 <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest flex justify-between">
                                   <span>Total Sales Volume</span>
                                   <span className="text-slate-600">KSh {totalSales.toLocaleString()}</span>
                                 </p>
                                 <div className="w-full bg-slate-200 h-1 mt-2 rounded-full overflow-hidden">
                                   <div className="bg-green-500 h-full w-[10%]"></div>
                                 </div>
                                 <p className="text-[8px] text-slate-400 mt-1 text-right">10% Margin</p>
                              </div>

                              <button 
                                onClick={() => handleVerifyClusterRemittance(clusterName, date)}
                                className="w-full bg-black text-white py-4 rounded-xl font-black uppercase text-[10px] tracking-widest shadow-xl hover:bg-slate-800 transition-all flex items-center justify-center gap-2"
                              >
                                <i className="fas fa-stamp"></i> Verify & Seal
                              </button>
                           </div>
                        </div>
                      );
                   });
                })()}
              </div>
            </div>
            <AuditLogTable onEdit={handleEditRecord} data={records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && (r.status === RecordStatus.VERIFIED) && isJulyOnwards(r.date))} title="Verified Orders Ledger" groupBy="cluster_and_date" isSystemDev={isSystemDev} agentIdentity={agentIdentity} currentPortal={currentPortal} marketView={marketView} handleDeleteRecord={handleDeleteRecord} />
          </div>
        )}

        {currentPortal === 'BOARD' && agentIdentity && (
          <div className="space-y-12 animate-in fade-in duration-300">
            {/* Comprehensive 6-Month Management Report */}
            <ManagementReport
              records={records}
              farmFormsData={farmFormsData}
              users={combinedUsers}
              produceListings={produceListings}
              dynamicClusters={dynamicClusters}
              agentIdentity={agentIdentity}
            />

            {/* Grand Totals Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
               <div className="bg-slate-900 rounded-[2.5rem] p-10 text-white shadow-xl relative overflow-hidden">
                  <div className="relative z-10">
                     <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] mb-2">All Time Grand Total Sales Volume</p>
                     <p className="text-4xl font-black text-white">KSh {grandTotalVolume.toLocaleString()}</p>
                     <p className="text-[10px] font-bold text-slate-500 mt-2 uppercase">All Food Coops Combined</p>
                  </div>
                  <div className="absolute right-0 bottom-0 opacity-10 p-6">
                     <i className="fas fa-chart-line text-8xl"></i>
                  </div>
               </div>
               
               <div className="bg-green-600 rounded-[2.5rem] p-10 text-white shadow-xl relative overflow-hidden">
                  <div className="relative z-10">
                     <p className="text-[10px] font-black text-green-200 uppercase tracking-[0.3em] mb-2">All Time Grand Total Coop Commission</p>
                     <p className="text-4xl font-black text-white">KSh {grandTotalCommission.toLocaleString()}</p>
                     <p className="text-[10px] font-bold text-green-200 mt-2 uppercase">Total Revenue Generated (10% Share)</p>
                  </div>
                  <div className="absolute right-0 bottom-0 opacity-10 p-6">
                     <i className="fas fa-hand-holding-dollar text-8xl"></i>
                  </div>
               </div>
            </div>

            <div className="bg-white p-10 rounded-[2.5rem] border border-slate-200 shadow-xl overflow-hidden">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-10 gap-4">
                <h3 className="text-sm font-black text-black uppercase tracking-tighter border-l-4 border-green-500 pl-4">Food Coop Performance Breakdown</h3>
                <div className="flex items-center gap-4">
                  <select 
                    value={boardTimeFilter} 
                    onChange={(e) => setBoardTimeFilter(e.target.value as any)}
                    className="bg-slate-50 border border-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-widest rounded-xl px-4 py-2.5 outline-none focus:border-green-500 transition-all cursor-pointer"
                  >
                    <option value="7">Last 7 Days</option>
                    <option value="14">Last 14 Days</option>
                    <option value="28">Last 28 Days</option>
                    <option value="all">All Time</option>
                  </select>
                  {renderExportButtons(true)}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] border-b border-slate-50">
                    <tr><th className="pb-6">Food Coops</th><th className="pb-6">Total Sales Volume (Ksh)</th><th className="pb-6">Coop Commission (10%)</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {boardMetrics.clusterPerformance.map(([cluster, stats]) => (
                      <tr key={cluster} className="hover:bg-slate-50/50"><td className="py-6 font-black text-black uppercase text-[11px]">{cluster}</td><td className="py-6 font-black text-slate-900 text-[11px]">KSh {stats.volume.toLocaleString()}</td><td className="py-6 font-black text-green-600 text-[11px]">KSh {stats.profit.toLocaleString()}</td></tr>
                    ))}
                    <tr className="bg-slate-900 text-white rounded-3xl overflow-hidden shadow-xl">
                      <td className="py-6 px-8 font-black uppercase text-[11px] rounded-l-3xl">Aggregate Performance</td>
                      <td className="py-6 font-black text-[11px]">KSh {boardMetrics.clusterPerformance.reduce((a, b) => a + b[1].volume, 0).toLocaleString()}</td>
                      <td className="py-6 px-8 font-black text-green-400 text-[11px] rounded-r-3xl">KSh {boardMetrics.clusterPerformance.reduce((a, b) => a + b[1].profit, 0).toLocaleString()}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <OrdersDashboard
              orders={marketOrders}
              produceListings={produceListings}
              agentIdentity={agentIdentity}
              clusters={dynamicClusters}
              onCreateOrder={handleCreateDirectOrder}
              onFulfillOrder={handleFulfillOrderDirect}
              onDeleteOrder={handleClearTestOrder}
              title="National Counter COP 31 & Customer Orders Tracker"
            />
            <AuditLogTable onEdit={handleEditRecord} data={records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && isJulyOnwards(r.date))} title="Universal Ledger" isSystemDev={isSystemDev} agentIdentity={agentIdentity} currentPortal={currentPortal} marketView={marketView} handleDeleteRecord={handleDeleteRecord} />
          </div>
        )}

        {currentPortal === 'FORMS' && agentIdentity && (
          <div className="animate-in fade-in duration-300">
            <FarmForms agentIdentity={agentIdentity} dynamicClusters={dynamicClusters} users={combinedUsers} onFormSubmitted={handleFarmFormSubmitted} farmFormsData={farmFormsData} />
          </div>
        )}

        {currentPortal === 'GALLERY' && (
          <GalleryPortal
            items={galleryItems}
            agentIdentity={agentIdentity}
            clusters={dynamicClusters}
            onSaveItem={handleSaveGalleryItem}
            onDeleteItem={handleDeleteGalleryItem}
            onNavigateLogin={() => navigateToPortal('LOGIN')}
          />
        )}

        {currentPortal === 'CROP_CALENDAR' && (
          <div className="container mx-auto px-4 py-8 animate-in fade-in duration-300">
            <AgroecologicalCropCalendar 
              agentIdentity={agentIdentity || { name: 'Guest Farmer', role: 'Farmer', cluster: 'Migori', phone: '' }} 
              farmBaselines={farmBaselines} 
              displayLogs={solidarityLogs} 
            />
          </div>
        )}

        {currentPortal === 'FARM_DATA' && agentIdentity && (
          <div className="animate-in fade-in duration-300">
            <FarmDataMap 
              data={farmFormsData} 
              isSystemDev={isSystemDev}
              users={combinedUsers}
              onRefresh={() => {
                void loadFarmRecords();
              }}
            />
          </div>
        )}



        {currentPortal === 'COOP_RANKING' && (
          <CoopRanking records={records} />
        )}

        {currentPortal === 'TABLE_BANKING' && agentIdentity && (
          <div className="animate-in fade-in duration-300 space-y-12">
            <TableBanking agentIdentity={agentIdentity} clusters={dynamicClusters} />
            <FoodBankingLedger agentIdentity={agentIdentity} isSystemDev={isSystemDev} clusters={dynamicClusters} />
          </div>
        )}

        {currentPortal === 'VOUCHERS' && agentIdentity && (
          <div className="animate-in fade-in duration-300">
            <PhysicalVoucherGenerator />
          </div>
        )}

        {currentPortal === 'FOOD_BANK_VOUCHERS' && agentIdentity && (
          <FoodBankVouchers />
        )}

        {currentPortal === 'SYSTEM' && isSystemDev && agentIdentity && (
          <div className="space-y-12 animate-in fade-in duration-300">
            <ManagementReport
              records={records}
              farmFormsData={farmFormsData}
              users={combinedUsers}
              produceListings={produceListings}
              dynamicClusters={dynamicClusters}
              agentIdentity={agentIdentity}
            />

            <div className="bg-white p-10 rounded-[2.5rem] border border-slate-200 shadow-xl">
              <h3 className="text-sm font-black text-black uppercase tracking-tighter border-l-4 border-blue-500 pl-4 mb-6">Food Coop Management</h3>
              <div className="flex flex-col md:flex-row gap-4">
                <input 
                  type="text" 
                  id="newFoodCoopInput"
                  placeholder="Enter new Food Coop name" 
                  className="flex-1 bg-slate-50 border border-slate-100 rounded-2xl px-6 py-4 font-bold text-black outline-none focus:bg-white focus:border-blue-400 transition-all min-w-[200px]"
                />
                <button 
                  disabled={addCoopStatus.status === 'loading'}
                  onClick={async () => {
                    try {
                      setAddCoopStatus({ status: 'loading' });
                      
                      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Request timed out')), 15000));

                      const input = document.getElementById('newFoodCoopInput') as HTMLInputElement;
                      
                      if (!input || !input.value.trim()) {
                        setAddCoopStatus({ status: 'warning', message: 'Enter Name' });
                        setTimeout(() => setAddCoopStatus({ status: 'idle' }), 3000);
                        return;
                      }
                      
                      const newCoop = input.value.trim();
                      if (dynamicClusters.includes(newCoop)) {
                        setAddCoopStatus({ status: 'warning', message: 'Already Exists' });
                        setTimeout(() => setAddCoopStatus({ status: 'idle' }), 3000);
                        return;
                      }

                      const newCoops = [...customFoodCoops, newCoop];
                      setCustomFoodCoops(newCoops);
                      
                      const coopsPromise = supabase.from('pages').upsert({ id: 'system_food_coops', title: 'Food Coops', content: JSON.stringify(newCoops) });
                      const { error: coopsError } = await Promise.race([coopsPromise, timeoutPromise]) as any;
                      if (coopsError) throw coopsError;
                      
                      input.value = '';
                      
                      setAddCoopStatus({ status: 'success', message: 'Added Successfully' });
                      setTimeout(() => setAddCoopStatus({ status: 'idle' }), 3000);
                    } catch (err: any) {
                      console.error('Error adding Food Coop:', err);
                      const errorMsg = err?.message || 'Error occurred';
                      setAddCoopStatus({ status: 'error', message: errorMsg.slice(0, 30) });
                      setTimeout(() => setAddCoopStatus({ status: 'idle' }), 5000);
                    }
                  }}
                  className={`text-white px-8 py-4 rounded-2xl font-black text-[11px] uppercase tracking-widest shadow-xl whitespace-nowrap transition-all ${
                    addCoopStatus.status === 'success' ? 'bg-green-600' :
                    addCoopStatus.status === 'error' ? 'bg-red-600' :
                    addCoopStatus.status === 'warning' ? 'bg-orange-500' :
                    'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {addCoopStatus.status === 'loading' ? (
                    <><i className="fas fa-spinner fa-spin mr-2"></i> Processing...</>
                  ) : addCoopStatus.status === 'success' ? (
                    <><i className="fas fa-check mr-2"></i> {addCoopStatus.message}</>
                  ) : addCoopStatus.status === 'error' ? (
                    <><i className="fas fa-times mr-2"></i> {addCoopStatus.message}</>
                  ) : addCoopStatus.status === 'warning' ? (
                    <><i className="fas fa-exclamation-circle mr-2"></i> {addCoopStatus.message}</>
                  ) : (
                    <><i className="fas fa-plus mr-2"></i> Add Food Coop</>
                  )}
                </button>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                {dynamicClusters.map(c => (
                  <span key={c} className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-[10px] font-black uppercase tracking-widest">{c}</span>
                ))}
              </div>
            </div>
            <AdminInvite foodCoops={dynamicClusters} />
            <WeatherWidget defaultCluster="Mariwa" clusters={dynamicClusters} />
            <div className="bg-slate-900 text-white rounded-[2.5rem] p-10 border border-black shadow-2xl relative overflow-hidden">
              <div className="relative z-10 flex flex-col md:flex-row justify-between items-center gap-8">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.4em] text-green-500 mb-2">Cloud Storage Node</p>
                  <h4 className="text-2xl font-black uppercase tracking-tight">Master Database Repository</h4>
                </div>
                <div className="flex flex-wrap gap-4">
                  <button onClick={handleDeleteAllProduce} className="bg-red-600 text-white px-8 py-4 rounded-2xl font-black text-[11px] uppercase tracking-widest hover:bg-red-700 shadow-xl flex items-center gap-2">
                    <i className="fas fa-warehouse"></i> Purge Repository
                  </button>
                  <button onClick={handlePurgeAuditLog} className="bg-red-600 text-white px-8 py-4 rounded-2xl font-black text-[11px] uppercase tracking-widest hover:bg-red-700 shadow-xl flex items-center gap-2">
                    <i className="fas fa-file-invoice-dollar"></i> Purge Ledger
                  </button>
                  <button onClick={handlePurgeOrders} className="bg-red-600 text-white px-8 py-4 rounded-2xl font-black text-[11px] uppercase tracking-widest hover:bg-red-700 shadow-xl flex items-center gap-2">
                    <i className="fas fa-shopping-basket"></i> Purge Orders
                  </button>
                  <button onClick={handlePurgeUsers} className="bg-red-600/80 text-white px-8 py-4 rounded-2xl font-black text-[11px] uppercase tracking-widest hover:bg-red-700 shadow-xl flex items-center gap-2">
                    <i className="fas fa-users-slash"></i> Purge Users
                  </button>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-[2.5rem] p-10 border border-slate-200 shadow-xl"><h3 className="text-sm font-black text-black uppercase tracking-tighter mb-8 border-l-4 border-red-600 pl-4">Agent Activation & Security</h3><div className="overflow-x-auto"><table className="w-full text-left"><thead className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-4"><tr><th className="pb-4">User Identity</th><th className="pb-4">Role / Node</th><th className="pb-4">Metadata</th><th className="pb-4">Status</th><th className="pb-4 text-right">Access Control</th></tr></thead><tbody className="divide-y">
            {combinedUsers.map(u => (
              <tr key={u.phone} className="group hover:bg-slate-50/50">
                <td className="py-6">
                  <p className="text-sm font-black uppercase text-black">{u.name}</p>
                  <p className="text-[10px] font-bold text-slate-400">{u.phone}</p>
                  {u.email && <p className="text-[9px] font-medium text-blue-500">{u.email}</p>}
                </td>
                <td className="py-6">
                  <p className="text-[11px] font-black text-black uppercase">{u.role}</p>
                  <p className="text-[9px] text-slate-400 font-bold">{(u.role === SystemRole.SYSTEM_DEVELOPER || u.role === SystemRole.FINANCE_OFFICER || u.role === SystemRole.AUDITOR || u.role === SystemRole.MANAGER) ? '-' : u.cluster}</p>
                </td>
                <td className="py-6">
                  <div className="space-y-1">
                    {u.lastSignInAt && (
                      <p className="text-[9px] font-bold text-slate-500 uppercase">
                        Last Seen: <span className="text-black">{new Date(u.lastSignInAt).toLocaleDateString()}</span>
                      </p>
                    )}
                    {u.provider && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[8px] font-black uppercase text-slate-400 tracking-wider">
                        via {u.provider}
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-6"><span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest ${u.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : 'bg-red-50 text-red-600'}`}>{u.status || 'AWAITING'}</span></td>
                <td className="py-6 text-right"><div className="flex items-center justify-end gap-3">{u.status === 'ACTIVE' ? (<button type="button" onClick={(e) => { e.stopPropagation(); handleToggleUserStatus(u.phone, 'ACTIVE'); }} className="bg-white border border-red-200 text-red-600 px-6 py-2.5 rounded-2xl text-[10px] font-black uppercase shadow-sm">Deactivate</button>) : (<button type="button" onClick={(e) => { e.stopPropagation(); handleToggleUserStatus(u.phone); }} className="bg-green-500 text-white px-6 py-2.5 rounded-2xl text-[10px] font-black uppercase shadow-md">Reactivate</button>)}<button type="button" onClick={(e) => { e.stopPropagation(); handleDeleteUser(u.phone); }} className="text-slate-300 hover:text-red-600 p-2"><i className="fas fa-trash-alt text-[12px]"></i></button></div></td>
              </tr>
            ))}
          </tbody></table></div></div><AuditLogTable onEdit={handleEditRecord} data={records.filter(r => ( (r.isAggregate === true || r.cropType === 'AGGREGATE (Weekly)') && !r.cropType?.startsWith('Table Banking') ) && isJulyOnwards(r.date))} title="Universal Ledger" isSystemDev={isSystemDev} agentIdentity={agentIdentity} currentPortal={currentPortal} marketView={marketView} handleDeleteRecord={handleDeleteRecord} /></div>
        )}
      </main>

      {/* Order Modal (Supports both Listed Products & Unlisted Custom Products) */}
      {(orderingProduct || isCustomOrderModalOpen) && agentIdentity && (
        <OrderModal 
          product={orderingProduct} 
          agentIdentity={agentIdentity} 
          clusters={dynamicClusters}
          prefill={customOrderPrefill}
          onClose={() => {
            setOrderingProduct(null);
            setIsCustomOrderModalOpen(false);
            setCustomOrderPrefill(undefined);
          }} 
          onSubmit={async (order) => {
            setOrderingProduct(null);
            setIsCustomOrderModalOpen(false);
            setCustomOrderPrefill(undefined);
            await handleCreateDirectOrder(order);
            const isCop31 = order.eventTag === 'COUNTER_COP_31';
            alert(
              `${isCop31 ? 'Counter COP 31 Order' : 'Order'} placed for ${order.customerName}! ` +
              `Total: KSh ${(order.totalAmount || 0).toLocaleString()} ` +
              `(${order.deliveryFee === 0 ? 'Free Delivery' : `Delivery KSh ${order.deliveryFee}`}). ` +
              `Reflected in Marketplace, Market -> Sales Portal & Board/Finance Orders Summary.`
            );
          }} 
        />
      )}

      {/* AI Report Modal */}
      {isReportOpen && reportData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setIsReportOpen(false)}>
          <div className="bg-white w-full max-w-4xl max-h-[80vh] rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-8 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <div className="flex items-center gap-4">
                 <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-2xl flex items-center justify-center"><i className="fas fa-robot text-xl"></i></div>
                 <div>
                   <h3 className="text-xl font-black text-black uppercase tracking-tight">AI Market Audit</h3>
                 </div>
              </div>
              <button onClick={() => setIsReportOpen(false)} className="w-10 h-10 rounded-full bg-slate-200 hover:bg-red-50 hover:text-red-600 transition-colors flex items-center justify-center"><i className="fas fa-times"></i></button>
            </div>
            <div className="p-8 overflow-y-auto flex-1 bg-white font-medium text-slate-600 leading-relaxed text-sm whitespace-pre-wrap">
              {reportData}
            </div>
            <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button onClick={() => setIsReportOpen(false)} className="bg-black text-white px-8 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800">Close Report</button>
            </div>
          </div>
        </div>
      )}

      {/* News Article Modal */}
      {viewingNewsArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={handleCloseNews}>
          <div className="bg-white w-full max-w-3xl max-h-[85vh] rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="relative h-64 shrink-0">
               <img src={viewingNewsArticle.image} alt={viewingNewsArticle.title} className="w-full h-full object-cover" />
               <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent"></div>
               <div className="absolute top-4 right-4 flex gap-2">
                 {canManageNews && (
                   <button 
                     onClick={() => {
                       setEditingNewsArticle(viewingNewsArticle);
                       setCurrentPortal('NEWS');
                       setViewingNewsArticle(null);
                     }} 
                     title="Edit Post" 
                     className="w-10 h-10 rounded-full bg-white/20 hover:bg-white text-white hover:text-black backdrop-blur-md flex items-center justify-center transition-all"
                   >
                     <i className="fas fa-edit"></i>
                   </button>
                 )}
                 <button onClick={() => handleShareNews(viewingNewsArticle)} title="Copy Link" className="w-10 h-10 rounded-full bg-white/20 hover:bg-white text-white hover:text-black backdrop-blur-md flex items-center justify-center transition-all">
                    <i className="fas fa-link"></i>
                 </button>
                 <button onClick={handleCloseNews} className="w-10 h-10 rounded-full bg-white/20 hover:bg-white text-white hover:text-black backdrop-blur-md flex items-center justify-center transition-all">
                    <i className="fas fa-times"></i>
                 </button>
               </div>
               <div className="absolute bottom-6 left-8 right-8">
                  <span className="px-3 py-1 bg-green-500 text-white rounded-full text-[9px] font-black uppercase tracking-widest mb-3 inline-block">{viewingNewsArticle.category}</span>
                  <h2 className="text-2xl md:text-3xl font-black text-white leading-tight">{viewingNewsArticle.title}</h2>
               </div>
            </div>
            
            <div className="p-8 md:p-12 overflow-y-auto flex-1 bg-white">
               <div className="flex items-center gap-4 mb-8 pb-8 border-b border-slate-100">
                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                      <i className="fas fa-user-circle text-2xl"></i>
                  </div>
                  <div>
                     <p className="text-sm font-black text-black uppercase">{viewingNewsArticle.author}</p>
                     <p className="text-xs text-slate-500 font-medium">{viewingNewsArticle.role}</p>
                  </div>
                  <div className="ml-auto text-right">
                     <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Published</p>
                     <p className="text-xs font-bold text-black">{viewingNewsArticle.date}</p>
                  </div>
               </div>
               
               <div 
                 className="prose prose-slate max-w-none font-medium text-slate-600 leading-relaxed"
                 dangerouslySetInnerHTML={{ __html: String(viewingNewsArticle.content) }}
               />
            </div>
          </div>
        </div>
      )}

      {/* Copyright Footer */}
      <footer className="container mx-auto px-6 py-8 mt-12 border-t border-slate-100 text-center relative z-20">
        <p className="text-slate-400 text-xs font-medium">
          &copy; {new Date().getFullYear()} Kenyan Peasants League (KPL) Food Coop Market. All rights reserved.
        </p>
      </footer>
      </div>
    </div>
  );
};

export default App;
