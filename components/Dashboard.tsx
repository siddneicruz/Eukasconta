
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { monthInPeriod, monthOn, yearOn } from '../services/monthsSelect';
import { useMonthPick } from './useMonthPick';
import { Receipt, DashboardConfig, TaxonomyNode, MasterProduct, ItemFilter } from '../types';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, AreaChart, Area, XAxis, YAxis, CartesianGrid, BarChart, Bar, LabelList } from 'recharts';
import InteractiveDonut from './InteractiveDonut';
import { groupTotals, kindSplit, spendGroupOf } from '../services/spendGroups';
import PercentRing from './PercentRing';
import PeriodPicker from './PeriodPicker';
import ReceiptRow from './ReceiptRow';
import ItemSearchBox from './ItemSearchBox';
import ItemPriceInsight from './ItemPriceInsight';
import { useStoreNames } from './StoreNamesContext';
import MarketTickerCard from './MarketTickerCard';
import ProduceCompareCard from './ProduceCompareCard';
import LazyMount from './LazyMount';
import ReportsPanorama from './ReportsPanorama';
import DeptChipsBar from './DeptChipsBar';
import { GROCERY_STORE_TYPES } from '../services/storeTypes';
import { homeCenterOf } from '../services/sharedLoader';
import { 
    Calendar, Fuel, Home, Shirt, ShoppingCart, ScanLine, History, 
    BarChart3, Settings, Filter, CalendarDays, RotateCcw, 
    Beef, Bird, Fish, PiggyBank, Brush, Milk, Waves, Baby, Smartphone, MoveHorizontal, Carrot,
    Gem, ChevronDown, ChevronUp, Coffee, Wine, Pizza, Candy, IceCream, Utensils, Laptop, PenTool, Wrench,
    TrendingUp, LineChart, Croissant, CakeSlice, Cookie, Wheat, ChefHat, Palette, Store, Clock, ChevronRight,
    Egg, Apple, Cherry, Salad, Beer, CupSoda, Eraser, Zap, PawPrint, ShoppingBag,
    Banana, Grape, Citrus, LeafyGreen,
    Shrimp, Drumstick, Sandwich, Popcorn, Donut, Lollipop, Martini, GlassWater,
    Cigarette, Watch, Briefcase, Footprints, Glasses, Umbrella, Backpack, Sparkles,
    Sprout, Leaf, Flower2, Circle, Droplets, Bean, Bath, Smile, Heart, HeartPulse,
    Pill, Stethoscope, Activity, Bandage, Thermometer, Scissors, Sun, Moon,
    Wind, Cloud, CloudRain, Battery, Hammer,
    Bed, Lamp, Refrigerator, Fan, Monitor, Tv, Headphones,
    Speaker, Camera, Cpu, Binary, Code, Keyboard, Mouse, Wifi, Bluetooth, HardDrive,
    Coins, CreditCard, Wallet, Banknote, Landmark, PieChart as PieChartIcon, BarChart4,
    Target, Calculator, Lock, Key, Shield, Receipt as ReceiptIcon, Car, Plane, Bike,
    Bus, Truck, Ship, MapPin, Navigation, Container, Bone, Cat,
    Dog, Rabbit, Turtle, Snail, Bug, Trophy, Medal, Dumbbell, Book, Languages,
    GraduationCap, Library, Notebook, Box, Package, Archive, Soup,
    Lightbulb, Scroll, Flame, PartyPopper, Recycle, Vegan, Snowflake, ArrowLeftRight
} from 'lucide-react';
import { getIconByName } from '../services/allIcons';
import { emojiFor } from '../services/emojiIcons';
import { emojiIconFor } from './EmojiIcon';
import { Plus as PlusIcon, Minus as MinusIcon } from 'lucide-react';
import { TL_AXIS_Y_WIDTH, TL_MARGIN_RIGHT as TIMELINE_MARGIN_RIGHT, renderTimelineTick, renderTimelineYTick, useElementWidth } from '../services/chartFormat';
import { buildEvolution } from '../services/evolutionSeries';
import DeptFilterSheet from './DeptFilterSheet';
import StoreTypeFilter from './StoreTypeFilter';
import { applyStoreTypeFilter, useStoreTypeFilter, NO_STORE_TYPE } from '../services/storeTypes';
import StoreRanking from './StoreRanking';
import { useLayers } from './LayersContext';
import { useDeptFilter, isDeptFilterActive, invertDeptFilter, NO_DEPT_FILTER, deptFilterLabel, deptLabelFor, applyDeptFilter, buildDeptOptions } from '../services/deptFilter';
import { projectReceipts, makeItemMatcher, toHistoryItems, itemFilterTitle } from '../services/itemSearch';
import { periodLabel } from '../services/productPriceStats';
import { isCurrentMonthPeriod } from '../services/currentMonth';
import { MONTHS_SHORT, shortPeriod } from '../services/periodFilter';
import { titleCase, properCase, shortLabels, isUnidentifiedName, UNIDENTIFIED_LABEL, deptKey, sameDept } from '../services/textFormat';
import { CHART_COLORS, CATEGORY_COLORS } from '../services/chartTheme';

interface DashboardProps {
  /** sobe a cada toque em "Início" estando no Início: tira o filtro de item e volta ao período anterior */
  homeTap?: number;
  receipts: Receipt[];
  taxonomy: TaxonomyNode[];
  config: DashboardConfig;
  onConfigChange: (config: DashboardConfig) => void;
  onCategoryClick?: (category: string) => void;
  onScanClick: () => void;
  onHistoryClick: () => void;
  onReportsClick: () => void;
  onQuotesClick?: () => void;
  onSettingsClick: () => void;
  onEditIcon?: (category: string) => void;
  onSelectReceipt?: (receipt: Receipt) => void;
  masterProducts?: MasterProduct[];
  establishments?: { cnpj?: string; latitude?: number; longitude?: number }[];
  onOpenEstablishment?: (name: string) => void;
}


export const getCustomMeta = (category: string) => {
    try {
        const stored = localStorage.getItem('eukasconta_category_meta');
        if (stored) {
            const meta = JSON.parse(stored);
            if (meta[category.trim()]) return meta[category.trim()];
            const masterKey = category.split(' - ')[0].trim(); 
            if (meta[masterKey]) return meta[masterKey];
        }
    } catch(e) {}
    return null;
};

// Só a correspondência por palavra-chave, sem verificar personalização nem
// aplicar o ícone padrão — retorna null quando nada bate, para quem chama
// (ex: a herança de hierarquia da Taxonomia) saber que precisa continuar
// procurando em vez de aceitar um "ShoppingBag" genérico como resposta.
export const matchIconByKeyword = (category: string): any => {
    const norm = category.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    // ===== Taxonomia de Supermercado (18 departamentos) =====
    // Nomes de departamento/categoria por extenso vêm primeiro, antes das
    // palavras soltas mais genéricas mais abaixo, para não perder pra elas.
    if (norm.includes('acougue') && (norm.includes('peixaria') || norm.includes('pescado'))) return Beef;
    if (norm.includes('acougue')) return Beef;
    if (norm.includes('cordeiro') || norm.includes('caprinos') || norm.includes('exoticos')) return Beef;
    if (norm.includes('churrasco') || norm.includes('espeto')) return Flame;
    if (norm.includes('peixaria') || norm.includes('bacalhau')) return Fish;
    if (norm.includes('cortes nobres') || norm.includes('corte nobre')) return Beef;

    if (norm.includes('frios e laticinios')) return Milk;
    if (norm.includes('laticinios') || norm.includes('queijo') || norm.includes('manteiga') || norm.includes('requeijao') || norm.includes('margarina')) return Milk;
    if (norm.includes('embutido') || norm.includes('frios')) return Sandwich;

    if (norm.includes('hortifruti')) return Salad;
    if (norm.includes('frutas')) return Apple;
    if (norm.includes('legumes')) return Carrot;
    if (norm.includes('verduras') || norm.includes('folhas')) return LeafyGreen;
    if (norm.includes('organicos')) return Leaf;
    if (norm.includes('minimamente processados')) return Salad;

    if (norm.includes('padaria e confeitaria')) return Croissant;
    if (norm.includes('confeitaria')) return CakeSlice;

    if (norm.includes('mercearia basica')) return Wheat;
    if (norm.includes('mercearia doce') || norm.includes('matinais')) return Cookie;
    if (norm.includes('mercearia salgada') || norm.includes('conservas')) return Soup;
    if (norm.includes('sal e temperos') || norm.includes('especiarias')) return Palette;

    if (norm.includes('bebidas funcionais')) return HeartPulse;
    if (norm.includes('mixers') || norm.includes('gelo')) return GlassWater;
    if (norm.includes('destilados') || norm.includes('licores')) return Martini;
    if (norm.includes('bebidas')) return CupSoda;

    if (norm.includes('congelados')) return Snowflake;
    if (norm.includes('empanados') || norm.includes('processados')) return Drumstick;

    if (norm.includes('saudaveis e especiais')) return HeartPulse;
    if (norm.includes('sem gluten') || norm.includes('sem lactose')) return Activity;
    if (norm.includes('vegano') || norm.includes('vegetariano')) return Vegan;
    if (norm.includes('suplementos') || norm.includes('nutricao esportiva')) return Dumbbell;
    if (norm.includes('diet') || norm.includes('light') || norm.includes('zero')) return Activity;
    if (norm.includes('a granel') || norm.includes('produtos naturais')) return Leaf;

    if (norm.includes('mundo infantil') || norm.includes('alimentacao infantil')) return Baby;

    if (norm.includes('higiene e perfumaria') || norm.includes('perfumaria')) return Sparkles;
    if (norm.includes('barbear') || norm.includes('depilacao')) return Scissors;
    if (norm.includes('farmacia basica') || norm.includes('saude e farmacia') || norm === 'saude') return Pill;
    if (norm.includes('higiene intima')) return Droplets;
    if (norm.includes('rosto') || norm.includes('maquiagem')) return Sparkles;

    if (norm.includes('cuidados com roupas')) return Shirt;
    if (norm.includes('ambiente e controle de pragas') || norm.includes('pragas')) return Bug;
    if (norm.includes('descartaveis') || norm.includes('embalagens')) return Recycle;

    if (norm.includes('pet shop') || norm.includes('acessorios pet')) return PawPrint;
    if (norm.includes('caes')) return Dog;
    if (norm.includes('gatos')) return Cat;

    if (norm.includes('bazar e utilidades') || norm.includes('utensilios de cozinha')) return Home;
    if (norm.includes('mesa e copa')) return Utensils;
    if (norm.includes('casa e organizacao')) return Archive;
    if (norm.includes('eletricos e iluminacao')) return Lightbulb;
    if (norm.includes('papelaria')) return Notebook;
    if (norm.includes('automotivo')) return Car;
    if (norm.includes('jardinagem')) return Sprout;
    if (norm.includes('sazonais') || norm.includes('festas')) return PartyPopper;

    if (norm.includes('tabacaria')) return Cigarette;
    if (norm.includes('conveniencia')) return Store;

    if (norm.includes('rotisseria') || norm.includes('comida pronta') || norm.includes('pratos quentes') || norm.includes('assados')) return ChefHat;
    if (norm.includes('culinaria oriental')) return Utensils;
    if (norm.includes('saladas e sanduiches prontos')) return Sandwich;

    // Gastronomia & Produtos Específicos
    if (norm.includes('bolo') || norm.includes('torta')) return CakeSlice;
    if (norm.includes('biscoito') || norm.includes('cookie') || norm.includes('bolacha')) return Cookie;
    if (norm.includes('pao') || norm.includes('padaria') || norm.includes('baguete') || norm.includes('bisnaguinha')) return Croissant;
    if (norm.includes('farinha') || norm.includes('trigo') || norm.includes('massa') || norm.includes('macarrao') || norm.includes('lasanha')) return Wheat;
    if (norm.includes('arroz') || norm.includes('feijao') || norm.includes('grao') || norm.includes('lentilha') || norm.includes('grao-de-bico')) return Bean;
    if (norm.includes('tempero') || norm.includes('condimento') || norm.includes('sal') || norm.includes('pimenta') || norm.includes('caldo')) return Palette;
    if (norm.includes('oleo') || norm.includes('azeite') || norm.includes('vinagre')) return Droplets;
    if (norm.includes('acucar') || norm.includes('adocante')) return Candy;
    if (norm.includes('confeitaria')) return ChefHat;
    if (norm.includes('bomboniere') || norm.includes('chocolate') || norm.includes('doce') || norm.includes('bala') || norm.includes('chiclete')) return Candy;
    if (norm.includes('sorvete') || norm.includes('acai')) return IceCream;
    if (norm.includes('snack') || norm.includes('salgadinho') || norm.includes('batata palha') || norm.includes('doritos') || norm.includes('cheetos')) return Pizza;
    if (norm.includes('pipoca')) return Popcorn;
    if (norm.includes('donut')) return Donut;
    if (norm.includes('pirulito')) return Lollipop;
    if (norm.includes('cafe') || norm.includes('nespresso') || norm.includes('capsula') || norm.includes('matinais')) return Coffee;
    if (norm.includes('cha') || norm.includes('infusao')) return CupSoda;
    if (norm.includes('leite') || norm.includes('iogurte') || norm.includes('danone') || norm.includes('coalhada')) return Milk;
    if (norm.includes('queijo') || norm.includes('manteiga') || norm.includes('requeijao') || norm.includes('margarina')) return Utensils;
    if (norm.includes('carne') || norm.includes('bovino') || norm.includes('picanha') || norm.includes('alcatra') || norm.includes('file') || norm.includes('maminha') || norm.includes('fraldinha') || norm.includes('cupim') || norm.includes('acem') || norm.includes('patinho')) return Beef;
    if (norm.includes('suino') || norm.includes('porco') || norm.includes('bacon') || norm.includes('linguica') || norm.includes('salsicha') || norm.includes('lombo') || norm.includes('pernil') || norm.includes('panceta')) return PiggyBank;
    if (norm.includes('aves') || norm.includes('frango') || norm.includes('sobrecoxa') || norm.includes('peito') || norm.includes('coxa') || norm.includes('peru') || norm.includes('pato')) return Bird;
    if (norm.includes('frango') && (norm.includes('coxa') || norm.includes('asa'))) return Drumstick;
    if (norm.includes('pescado') || norm.includes('peixe') || norm.includes('salmao') || norm.includes('tilapia')) return Fish;
    if (norm.includes('camarao') || norm.includes('lagosta')) return Shrimp;
    if (norm.includes('ovo')) return Egg;
    if (norm.includes('sanduiche') || norm.includes('hamburguer')) return Sandwich;
    
    // Hortifruti - Muito mais específico
    if (norm.includes('banana')) return Banana;
    if (norm.includes('uva')) return Grape;
    if (norm.includes('morango') || norm.includes('amora') || norm.includes('framboesa') || norm.includes('pitaya')) return Cherry; 
    if (norm.includes('laranja') || norm.includes('limao') || norm.includes('mexerica') || norm.includes('tangerina') || norm.includes('citrico')) return Citrus;
    if (norm.includes('maca') || norm.includes('pera')) return Apple;
    if (norm.includes('manga') || norm.includes('mamao') || norm.includes('abacate') || norm.includes('pessego') || norm.includes('ameixa') || norm.includes('nectarina') || norm.includes('caqui')) return Citrus; // Citrus looks more like a round generic fruit than Apple
    if (norm.includes('cereja')) return Cherry;
    if (norm.includes('abacaxi')) return Zap; // Zap crown looks like pineapple top
    if (norm.includes('melancia') || norm.includes('coco') || norm.includes('maracuja') || norm.includes('melao')) return Circle; 
    
    if (norm.includes('cenoura')) return Carrot;
    if (norm.includes('batata') || norm.includes('mandioca') || norm.includes('mandioquinha') || norm.includes('inhame') || norm.includes('batata-doce')) return Carrot; 
    if (norm.includes('tomate') || norm.includes('pimentao') || norm.includes('berinjela') || norm.includes('abobora') || norm.includes('chuchu') || norm.includes('jilo')) return Circle; 
    if (norm.includes('cebola') || norm.includes('alho')) return Flower2; 
    if (norm.includes('cogumelo') || norm.includes('shimeji') || norm.includes('shitake')) return Sprout;
    if (norm.includes('milho')) return Wheat; 
    if (norm.includes('alface') || norm.includes('couve') || norm.includes('espinafre') || norm.includes('rucula') || norm.includes('acelga') || norm.includes('agriao')) return LeafyGreen;
    if (norm.includes('salada') || norm.includes('brocolis') || norm.includes('repolho') || norm.includes('couve-flor')) return Salad;
    if (norm.includes('noz') || norm.includes('castanha') || norm.includes('amendoim') || norm.includes('pistache') || norm.includes('amendoa')) return Leaf;
    
    // Cuidados Pessoais
    if (norm.includes('esmalte') || norm.includes('unha') || norm.includes('mao') || norm.includes('pe')) return Sparkles;
    if (norm.includes('shampoo') || norm.includes('condicionador') || norm.includes('cabelo')) return Waves;
    if (norm.includes('sabonete')) return Bath;
    if (norm.includes('creme dental') || norm.includes('escova') || norm.includes('oral')) return Smile;

    // Bebidas
    if (norm.includes('vinho') || norm.includes('espumante')) return Wine;
    if (norm.includes('cerveja') || norm.includes('chopp')) return Beer;
    if (norm.includes('refrigerante') || norm.includes('suco') || norm.includes('cha')) return CupSoda;
    if (norm.includes('agua') || norm.includes('tonica')) return GlassWater;
    if (norm.includes('drink') || norm.includes('gin') || norm.includes('vodka')) return Martini;
    
    // Casa & Limpeza
    if (norm.includes('vassoura') || norm.includes('rodo') || norm.includes('limpeza') || norm.includes('desinfetante')) return Brush;
    if (norm.includes('sabao') || norm.includes('detergente') || norm.includes('amaciante')) return Waves;
    if (norm.includes('papel higienico') || norm.includes('guardanapo')) return Scroll;
    if (norm.includes('lampada') || norm.includes('energia') || norm.includes('pilha') || norm.includes('bateria')) return Lightbulb;
    if (norm.includes('casa') || norm.includes('decoracao')) return Home;

    // Tecnologia & Outros
    if (norm.includes('transporte') || norm.includes('combustivel') || norm.includes('gasolina') || norm.includes('etanol') || norm.includes('diesel')) return Fuel;
    if (norm.includes('roupa') || norm.includes('moda') || norm.includes('camiseta') || norm.includes('calca') || norm.includes('bermuda')) return Shirt;
    if (norm.includes('sapato') || norm.includes('tenis') || norm.includes('chinelo')) return Footprints;
    if (norm.includes('bebe') || norm.includes('fralda') || norm.includes('infantil')) return Baby;
    if (norm.includes('eletronico') || norm.includes('celular') || norm.includes('fone')) return Smartphone;
    if (norm.includes('computador') || norm.includes('monitor')) return Monitor;
    if (norm.includes('ferramenta') || norm.includes('parafuso')) return Wrench;
    if (norm.includes('pet') || norm.includes('racao') || norm.includes('cachorro') || norm.includes('gato')) return PawPrint;
    if (norm.includes('relogio') || norm.includes('joia')) return Watch;
    if (norm.includes('oculos')) return Glasses;
    if (norm.includes('mochila') || norm.includes('bolsa')) return Backpack;
    if (norm.includes('guarda-chuva')) return Umbrella;
    if (norm.includes('cigarro') || norm.includes('fumo') || norm.includes('tabaco')) return Cigarette;
    if (norm.includes('luxo') || norm.includes('premium') || norm.includes('vip')) return Sparkles;

    return null;
};

export const getCategoryIcon = (category: string) => {
    const custom = getCustomMeta(category);
    if (custom && custom.icon) {
        if (custom.icon.startsWith('data:image/')) {
            return (props: any) => <img src={custom.icon} className={props.className} style={{ width: '1em', height: '1em', objectFit: 'contain', mixBlendMode: 'screen', ...props.style }} alt={category} />;
        }
        const IconComp = getIconByName(custom.icon);
        if (IconComp) return IconComp;
    }
    const em = emojiFor(category);
    if (em) return emojiIconFor(em);
    return matchIconByKeyword(category) || ShoppingBag;
};

// Cor definida na estrutura (taxonomia) para "Departamento - Divisão - ...": a do nó ou, na falta, a do pai mais próximo que tenha.
const taxFold = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
let taxCache: { raw: string | null; nodes: TaxonomyNode[] } = { raw: null, nodes: [] };
const taxonomyColorOf = (category: string): string | null => {
    try {
        const raw = localStorage.getItem('eukasconta_taxonomy');
        if (!raw) return null;
        if (taxCache.raw !== raw) { const v = JSON.parse(raw); taxCache = { raw, nodes: Array.isArray(v) ? v : [] }; }
        const nodes = taxCache.nodes;
        const parts = category.split(' - ').map(taxFold).filter(Boolean);
        if (!parts.length || !nodes.length) return null;
        let parent: string | null = null; let color: string | null = null; let found = 0;
        for (const part of parts) {
            const hit = nodes.find(n => n.parentId === parent && taxFold(n.name) === part)
                || (parent === null ? nodes.find(n => n.parentId === null && (taxFold(n.name).startsWith(part) || part.startsWith(taxFold(n.name)))) : undefined);
            if (!hit) break;
            found++; parent = hit.id; if (hit.color) color = hit.color;
        }
        return found === parts.length ? color : null;
    } catch { return null; }
};

export const getCategoryColor = (category: string) => {
    // 1. Tentar cor customizada EXATA primeiro
    try {
        const stored = localStorage.getItem('eukasconta_category_meta');
        if (stored) {
            const meta = JSON.parse(stored);
            if (meta[category.trim()]?.color) return meta[category.trim()].color;
        }
    } catch(e) {}
    
    // 1b. Cor do nó na estrutura (Config > Estrutura), com herança do pai: cada divisão ("Carne de Aves") tem a sua
    const nodeColor = taxonomyColorOf(category);
    if (nodeColor) return nodeColor;

    const norm = category.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    // a divisão manda: "Açougue e Peixaria - Carne de Aves" é de aves, não "carne" genérica
    const subNorm = category.includes(' - ') ? category.split(' - ').slice(1).join(' ').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : '';
    if (subNorm) {
        if (/\b(aves?|frango|galinha|peru)\b/.test(subNorm)) return '#F87171';
        if (/\b(suin[ao]s?|porco|lingui[cç]as?|embutidos?)\b/.test(subNorm)) return '#F472B6';
        if (/\b(pescados?|peixes?|mar|frutos do mar)\b/.test(subNorm)) return '#06B6D4';
        if (/\b(cordeiro|caprinos?|exoticos?)\b/.test(subNorm)) return '#A855F7';
    }
    
    // 2. Cores por palavras-chave ultra-específicas
    if (norm.includes('carne') || norm.includes('bovino')) return '#EF4444'; 
    if (norm.includes('frango') || norm.includes('ave')) return '#F87171'; 
    if (norm.includes('suino') || norm.includes('porco')) return '#F472B6'; 
    if (norm.includes('peixe') || norm.includes('mar')) return '#06B6D4'; 
    if (norm.includes('vegetal') || norm.includes('legume') || norm.includes('horta')) return '#22C55E'; 
    if (norm.includes('fruta')) return '#FACC15'; 
    if (norm.includes('banana')) return '#FDE047'; 
    if (norm.includes('abacaxi')) return '#FDE047';
    if (norm.includes('mamao')) return '#FB923C';
    if (norm.includes('uva')) return '#A855F7'; 
    if (norm.includes('morango')) return '#FB7185'; 
    if (norm.includes('laranja')) return '#FB923C'; 
    if (norm.includes('limao')) return '#84CC16'; 
    if (norm.includes('tomate')) return '#EF4444';
    if (norm.includes('alface')) return '#4ADE80';
    if (norm.includes('doce') || norm.includes('sobremesa') || norm.includes('chocolate')) return '#EC4899'; 
    if (norm.includes('bebida') || norm.includes('liquido')) return '#3B82F6'; 
    if (norm.includes('cerveja')) return '#F59E0B'; 
    if (norm.includes('vinho')) return '#7F1D1D'; 
    if (norm.includes('limpeza')) return '#8B5CF6'; 
    if (norm.includes('tecnologia')) return '#6366F1'; 
    if (norm.includes('combustivel')) return '#F59E0B'; 
    if (norm.includes('padaria')) return '#D97706'; 
    if (norm.includes('leite') || norm.includes('queijo')) return '#10B981'; 
    if (norm.includes('luxo') || norm.includes('premium')) return '#DDB94B'; 
    if (norm.includes('unha') || norm.includes('esmalte')) return '#EC4899';
    if (norm.includes('cabelo')) return '#6366F1';
    
    // 3. Despensa & Grãos (Multicolorido por sub-palavras)
    if (norm.includes('tempero') || norm.includes('condimento')) return '#F97316'; 
    if (norm.includes('oleo') || norm.includes('azeite')) return '#EAB308'; 
    if (norm.includes('farinha') || norm.includes('acucar')) return '#FDE68A'; 
    if (norm.includes('massa') || norm.includes('molho')) return '#DC2626'; 
    if (norm.includes('arroz') || norm.includes('feijao')) return '#78350F'; 
    if (norm.includes('matinais') || norm.includes('cafe')) return '#451A03'; 

    // 4. Se for uma subcategoria (contém " - "), forçar multicores determinístico
    if (category.includes(' - ')) {
        const subName = category.split(' - ').slice(1).join(' - ');
        let hash = 0;
        for (let i = 0; i < subName.length; i++) {
            hash = subName.charCodeAt(i) + ((hash << 5) - hash);
        }
        const hue = Math.abs(hash % 360);
        return `hsl(${hue}, 75%, 60%)`;
    }

    // 5. Mapeamento de Categorias Mestras (incluindo customizada do mestre)
    const key = category.split(' - ')[0].trim();
    const custom = getCustomMeta(key);
    if (custom && custom.color) return custom.color;

    const COLORS = CATEGORY_COLORS;
    
    if (COLORS[key]) return COLORS[key];

    // 6. Fallback Final
    let hash = 0;
    for (let i = 0; i < category.length; i++) {
        hash = category.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = Math.abs(hash % 360);
    return `hsl(${hue}, 60%, 50%)`;
};

// Encurta o nome do estabelecimento pro gráfico: tira palavras genéricas que
// não ajudam a identificar QUAL loja é (todo mundo tem um "Supermercado" ou
// "Auto Posto" no nome; o que diferencia é o resto) e corta em ~15 caracteres.
// Frases inteiras (não só palavras soltas) removidas do nome antes de exibir —
// por isso 'auto posto' precisa vir ANTES de 'posto' na lista: se 'posto'
// fosse removido primeiro, sobraria um 'auto' solto e sem sentido.
const GENERIC_ESTABLISHMENT_PHRASES = [
  'auto posto', 'posto', 'supermercado', 'mercearia', 'padaria', 'cooperativa', 'atacadista',
  'comercio', 'comercial', 'distribuidora', 'armazem', 'mercado', 'minimercado',
  'hipermercado', 'ltda', 'eireli', 's/a', 's.a',
];
// Nome da loja sem as palavras genéricas ("Supermercado", "Ltda"...). Devolve o nome inteiro limpo;
// quem precisa de um rótulo curto usa shortLabels (primeira palavra, mais palavras só se houver repetição).
const cleanEstablishmentName = (name: string): string => {
  if (isUnidentifiedName(name)) return UNIDENTIFIED_LABEL;
  let cleaned = name;
  // as palavras genéricas são achadas sem diferenciar acento, mas o nome que sobra mantém os acentos ("Super Útil", não "Super Util")
  GENERIC_ESTABLISHMENT_PHRASES.forEach(phrase => {
    const re = phrase.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/[aeiouc]/g, c => ({ a: '[aàáâãä]', e: '[eèéêë]', i: '[iìíîï]', o: '[oòóôõö]', u: '[uùúûü]', c: '[cç]' } as Record<string, string>)[c]);
    cleaned = cleaned.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${re}\\.?(?![\\p{L}\\p{N}])`, 'giu'), '$1 ');
  });
  // sobras de pontuação ("Ltda." vira "."), travessões e "e" soltos no fim
  cleaned = cleaned.replace(/\s+/g, ' ').replace(/\s+([.,;])/g, '$1').replace(/^[\s.,;\-–—]+|[\s.,;\-–—]+$/g, '').replace(/\s+(e|de|da|do)$/i, '').trim();
  return cleaned || name.trim();
};

const clip = (text: string, maxLen: number): string =>
  text.length > maxLen ? `${text.slice(0, maxLen - 1).trim()}…` : text;

const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
        const data = payload[0].payload;
        return (
            <div className="bg-zinc-950 border border-white/10 px-3 py-2 rounded-xl shadow-xl backdrop-blur-md">
                <p className="text-luxury-gold text-[11px] font-semibold leading-none">{data.label || data.name}</p>
                <p className="text-white font-serif text-[14px] leading-none mt-1.5 tabular-nums">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(data.value)}</p>
                {data.percentage && <p className="text-zinc-400 text-[11px] mt-1">{data.percentage.toFixed(1).replace('.', ',')}% do total</p>}
            </div>
        );
    }
    return null;
};

const Dashboard: React.FC<DashboardProps> = ({ homeTap = 0, receipts, taxonomy, config, onConfigChange, onCategoryClick, onScanClick, onHistoryClick, onReportsClick, onQuotesClick, onSettingsClick, onEditIcon, onSelectReceipt, masterProducts = [], establishments = [], onOpenEstablishment }) => {
  const setQuickRange = (range: '7d' | '30d' | 'thisMonth' | 'thisYear') => {
      const today = new Date();
      if (range === '7d' || range === '30d') onConfigChange({ ...config, quickFilter: range, month: null });
      else if (range === 'thisMonth') onConfigChange({ ...config, month: today.getMonth(), year: today.getFullYear(), quickFilter: null });
      else onConfigChange({ ...config, month: null, year: today.getFullYear(), quickFilter: null });
  };
  // filtro por departamento do Panorama (os chips Todos · Transporte · Hortifruti · Açougue…): também liga a cotação entre lojas por EAN daquele departamento
  // (é o mesmo filtro "Todas categorias" do topo: os chips abaixo do Hortifruti são só outro jeito de mexer nele)
  const [panoFilter, setPanoFilter] = useDeptFilter();
  const panoReceipts = useMemo(() => applyDeptFilter(receipts, panoFilter), [receipts, panoFilter]);
  // cotação de mercado: UMA roleta de categoria (Hortifruti por padrão, depois os departamentos, e 'Todas as categorias' no fim).
  // É independente do filtro do topo e do da análise.
  const [mktSel, setMktSel] = useState<string>(() => { try { return localStorage.getItem('eukasconta_home_market_sel') || 'HORTI'; } catch { return 'HORTI'; } });
  const pickMkt = (k: string) => { setMktSel(k); try { localStorage.setItem('eukasconta_home_market_sel', k); } catch { /* vale só nesta tela */ } };
  const plainName = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  const mktOptions = useMemo(() => {
    const depts = buildDeptOptions(receipts, receipts).filter(o => o.kind === 'dept').sort((a, b) => b.total - a.total)
      .filter(d => plainName(d.label) !== 'HORTIFRUTI');
    return [{ key: 'HORTI', label: 'Hortifruti' }, ...depts.map(d => ({ key: d.key, label: d.label })), { key: 'ALL', label: 'Todas as categorias' }];
  }, [receipts]);
  const mktValue = mktOptions.some(o => o.key === mktSel) ? mktSel : 'HORTI';
  const compareDept = useMemo(() => {
    if (mktValue === 'HORTI' || mktValue === 'ALL') return null;
    const opt = mktOptions.find(o => o.key === mktValue);
    return opt ? { slug: plainName(opt.label), label: opt.label } : null;
  }, [mktValue, mktOptions]);
  const [whereOpen, setWhereOpen] = useState<boolean>(() => { try { return localStorage.getItem('eukasconta_home_where_open') !== '0'; } catch { return true; } });
  const toggleWhere = () => setWhereOpen(o => { const n = !o; try { localStorage.setItem('eukasconta_home_where_open', n ? '1' : '0'); } catch { /* vale só nesta tela */ } return n; });
  const pickMonth = useMonthPick(config, onConfigChange);
  const [hoveredEstIdx, setHoveredEstIdx] = useState<number | null>(null);
  // No celular a barra de filtros fica numa linha só (categoria + período); toca no período para abrir o resto.
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Na cotação de mercado o cabeçalho de categoria/data sai de cena e quem fica travado no topo são as roletas da própria cotação.
  const filterBarRef = useRef<HTMLDivElement | null>(null);
  const [hideBar, setHideBar] = useState(false);
  const barEdge = useRef(0);   // onde termina a barra quando ela está visível (escondida ela sobe, e a medida mudaria)
  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const sec = document.querySelector('[data-testid="home-hortifruti"]') as HTMLElement | null;
      const bar = filterBarRef.current;
      if (!sec || !bar) return;
      if (bar.dataset.hidden !== 'true') barEdge.current = bar.getBoundingClientRect().bottom;
      const edge = barEdge.current;
      const r = sec.getBoundingClientRect();
      const inside = r.top <= edge - 8 && r.bottom > edge + 160;
      setHideBar(prev => (prev === inside ? prev : inside));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(check); };
    window.addEventListener('scroll', on, { passive: true, capture: true });
    window.addEventListener('resize', on);
    on();
    return () => { window.removeEventListener('scroll', on, true); window.removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, []);
  // Filtro de categorias: fica gravado no aparelho (não some ao limpar os outros filtros)
  const [deptFilter, setDeptFilter] = useDeptFilter();
  const layers = useLayers();   // grupos e itens (camadas 3 e 4) da estrutura de categorias
  const [deptSheetOpen, setDeptSheetOpen] = useState(false);
  const [spendOpen, setSpendOpen] = useState<boolean>(() => { try { return localStorage.getItem('eukasconta_spend_open') !== '0'; } catch { return true; } });
  const toggleSpend = () => setSpendOpen(o => { const n = !o; try { localStorage.setItem('eukasconta_spend_open', n ? '1' : '0'); } catch { /* sem armazenamento */ } return n; });
  const [groupSel, setGroupSel] = useState<string | null>(null); // tipo de gasto escolhido no gráfico de cima
  const deptActive = isDeptFilterActive(deptFilter);
  const hasFilters = !!(!isCurrentMonthPeriod(config) || config.establishment || config.item);
  const resetFilters = () => onConfigChange({ year: new Date().getFullYear(), month: new Date().getMonth(), category: null, quickFilter: null, customStartDate: '', customEndDate: '', establishment: null, item: null });
  // Ao escolher um item, o período vira o histórico inteiro (do primeiro cupom até hoje); ao limpar, volta ao período que estava
  const prevPeriodRef = React.useRef<Partial<DashboardConfig> | null>(null);
  useEffect(() => { if (homeTap && config.item) setItemFilter(null); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeTap]);
  const setItemFilter = (f: ItemFilter | null) => {
    if (f && !config.item) {
      prevPeriodRef.current = { year: config.year, month: config.month, months: config.months, quickFilter: config.quickFilter, customStartDate: config.customStartDate, customEndDate: config.customEndDate };
      const first = receipts.map(r => r.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()[0] || '';
      const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      onConfigChange({ ...config, item: f, quickFilter: 'custom', month: null, months: undefined, customStartDate: first, customEndDate: iso });
      return;
    }
    if (!f && config.item && prevPeriodRef.current) {
      const back = prevPeriodRef.current; prevPeriodRef.current = null;
      onConfigChange({ ...config, ...back, item: null });
      return;
    }
    onConfigChange({ ...config, item: f });
  };
  // Partes que só aparecem com a barra aberta no celular (no computador e no celular deitado ficam sempre)
  const moreCls = filtersOpen ? 'flex' : 'hidden md:flex ls:flex';
  const { aliasOf, nameOf, keyOf, typeOf } = useStoreNames();
  const [typeSel] = useStoreTypeFilter();
  const availableMasterCategories = useMemo(() => {
      return taxonomy
        .filter(n => n.level === 1)
        .map(n => n.name)
        .sort();
  }, [taxonomy]);

  // Com um item escolhido na busca, cada cupom passa a ter só as linhas desse item (e o total dessas linhas):
  // o painel inteiro (linha do tempo, departamentos, lojas, lista) reflete só ele.
  const itemReceipts = useMemo(() => projectReceipts(receipts, config.item), [receipts, config.item]);
  const receiptsById = useMemo(() => new Map(receipts.map(r => [r.id, r] as [string, Receipt])), [receipts]);

  // Período, loja e item (ainda sem o filtro de categorias: a folha de categorias mostra quanto cada uma gastou aqui)
  const periodAllTypes = useMemo(() => {
    return itemReceipts.filter(r => {
        let rDate = new Date(r.date + 'T12:00:00');
        if (isNaN(rDate.getTime())) rDate = new Date();
        
        if (config.establishment && keyOf(r.establishmentName, r.cnpj) !== config.establishment) return false;

        if (config.quickFilter === 'custom') {
            if (config.customStartDate && r.date < config.customStartDate) return false;
            if (config.customEndDate && r.date > config.customEndDate) return false;
            return true;
        }
        if (config.quickFilter === '7d' || config.quickFilter === '30d') {
            const days = config.quickFilter === '7d' ? 7 : 30;
            const limit = new Date();
            limit.setDate(limit.getDate() - days);
            return rDate >= limit;
        }
        
        if (rDate.getFullYear() !== config.year) return false;
        if (!monthInPeriod(config, rDate.getMonth())) return false;
        return true;
    });
  }, [itemReceipts, config, keyOf]);
  const periodReceipts = useMemo(() => applyStoreTypeFilter(periodAllTypes, typeSel, typeOf), [periodAllTypes, typeSel, typeOf]);

  // Com categorias tiradas (ou só algumas escolhidas), cada cupom fica só com as linhas que entram, e vale a soma delas
  const filteredReceipts = useMemo(
    () => [...applyDeptFilter(periodReceipts, deptFilter, layers)].sort((a, b) => b.date.localeCompare(a.date)),
    [periodReceipts, deptFilter, layers]);
  // Com um tipo de gasto escolhido, cada cupom fica só com as linhas desse tipo (e vale a soma delas); cupom sem linha do tipo sai
  const shownReceipts = useMemo(() => {
    if (!groupSel) return filteredReceipts;
    const out: Receipt[] = [];
    filteredReceipts.forEach(r => {
        const items = r.items.filter(it => spendGroupOf(it.category).id === groupSel);
        if (items.length === 0) return;
        out.push({ ...r, items, totalAmount: items.reduce((a, it) => a + (Number(it.totalPrice) || 0), 0) });
    });
    return out;
  }, [filteredReceipts, groupSel]);
  const deptOptions = useMemo(() => buildDeptOptions(receipts, periodReceipts, layers), [receipts, periodReceipts, layers]);
  const deptLabel = deptFilterLabel(deptFilter, k => deptLabelFor(deptOptions, k));

  // Resumo do item escolhido no período, e as compras dele para o gráfico de preço
  const itemSummary = useMemo(() => {
    if (!config.item) return null;
    let lines = 0, total = 0;
    filteredReceipts.forEach(r => r.items.forEach(i => { lines += 1; total += Number(i.totalPrice) || 0; }));
    return { lines, total };
  }, [config.item, filteredReceipts]);
  const itemHistory = useMemo(
    () => (config.item ? toHistoryItems(filteredReceipts, makeItemMatcher(config.item), nameOf) : []),
    [config.item, filteredReceipts, nameOf]);
  const openOriginal = (r: Receipt) => onSelectReceipt?.(receiptsById.get(r.id) || r);

  // Departamentos: "HORTIFRUTI", "Hortifruti" e "hortifruti" (ou com/sem acento) viram um só.
  // O nome que representa o grupo é o da taxonomia, se existir; senão o que mais gastou.
  const { chartData, totalSpent, allDepts, grandTotal } = useMemo(() => {
    const byKey = new Map<string, { total: number; variants: Map<string, number> }>();
    const official = new Map<string, string>();
    availableMasterCategories.forEach(n => official.set(deptKey(n), n));
    let total = 0;
    filteredReceipts.forEach(receipt => {
        receipt.items.forEach(item => {
            const raw = (item.category || 'Bazar e Outros').split(' - ')[0].trim() || 'Bazar e Outros';
            const key = deptKey(raw);
            const price = Number(item.totalPrice) || 0;
            let g = byKey.get(key);
            if (!g) { g = { total: 0, variants: new Map() }; byKey.set(key, g); }
            g.total += price;
            g.variants.set(raw, (g.variants.get(raw) || 0) + price);
            total += price;
        });
    });
    const rows = Array.from(byKey.entries()).map(([key, g]) => {
        const top = Array.from(g.variants.entries()).sort((a, b) => b[1] - a[1])[0][0];
        const name = official.get(key) || top;
        return { name, label: properCase(name), value: g.total, color: getCategoryColor(name), percentage: total > 0 ? (g.total / total) * 100 : 0 };
    });
    const sorted = rows.sort((a, b) => b.value - a.value);
    let shown = groupSel ? sorted.filter(r => spendGroupOf(r.name).id === groupSel) : sorted;
    // um tipo de gasto com um departamento só (ex.: Comer Fora e Delivery) não tem o que dividir: mostra as categorias dele
    if (groupSel && shown.length === 1) {
        const dept = shown[0].name, dk = deptKey(dept);
        const subs = new Map<string, number>();
        filteredReceipts.forEach(r => r.items.forEach(item => {
            const parts = (item.category || '').split(' - ');
            if (deptKey(parts[0].trim()) !== dk) return;
            const sub = (parts.slice(1).join(' - ').trim()) || 'Sem categoria';
            subs.set(sub, (subs.get(sub) || 0) + (Number(item.totalPrice) || 0));
        }));
        const sum = Array.from(subs.values()).reduce((a, v) => a + v, 0);
        if (subs.size > 1 && sum > 0) {
            const PAL = ['#ec4899', '#f59e0b', '#22c55e', '#38bdf8', '#a855f7', '#ef4444', '#14b8a6', '#eab308'];
            shown = Array.from(subs.entries()).sort((a, b) => b[1] - a[1]).map(([sub, v], i) => ({ name: `${dept} - ${sub}`, label: properCase(sub), value: v, color: PAL[i % PAL.length], percentage: (v / sum) * 100 }));
        }
    }
    return { chartData: shown, totalSpent: groupSel ? shown.reduce((a, r) => a + r.value, 0) : total, allDepts: sorted, grandTotal: total };
  }, [filteredReceipts, availableMasterCategories, groupSel]);
  const groupRows = useMemo(() => groupTotals(allDepts), [allDepts]);

  // Lojas: o mesmo apelido (ou o mesmo nome) vira uma barra só. `name` é a identidade usada no filtro;
  // `raw` é o nome do cupom que mais gastou, para quando a loja não tem apelido.
  const establishmentData = useMemo(() => {
    const agg = new Map<string, { value: number; alias: string | null; cnpj?: string; raws: Map<string, number> }>();
    shownReceipts.forEach(r => {
        const v = r.totalAmount;
        const key = keyOf(r.establishmentName, r.cnpj);
        let g = agg.get(key);
        if (!g) { g = { value: 0, alias: aliasOf(r.establishmentName, r.cnpj), cnpj: r.cnpj, raws: new Map() }; agg.set(key, g); }
        g.value += v;
        g.raws.set(r.establishmentName, (g.raws.get(r.establishmentName) || 0) + v);
    });
    return Array.from(agg.entries())
        .map(([name, g]) => { const raw = Array.from(g.raws.entries()).sort((a, b) => b[1] - a[1])[0][0]; const t = typeOf(raw, g.cnpj); return { name, alias: g.alias, raw, value: g.value, type: t === NO_STORE_TYPE ? '' : t }; })
        .sort((a, b) => b.value - a.value)
        .slice(0, 15); // Top 15 para manter a estética limpa
  }, [shownReceipts, keyOf, aliasOf, typeOf]);

  // Nome para mostrar de cada loja (por identidade), também para as lojas que o filtro escondeu
  const storeLabels = useMemo(() => {
    const m = new Map<string, string>();
    receipts.forEach(r => {
        const key = keyOf(r.establishmentName, r.cnpj);
        if (m.has(key)) return;
        const alias = aliasOf(r.establishmentName, r.cnpj);
        m.set(key, alias || (isUnidentifiedName(r.establishmentName) ? UNIDENTIFIED_LABEL : titleCase(cleanEstablishmentName(r.establishmentName))));
    });
    return m;
  }, [receipts, keyOf, aliasOf]);
  const storeLabel = (key: string) => storeLabels.get(key) || '';

  // Rótulos curtos dos gráficos: o apelido quando existe; senão a primeira palavra do nome, e mais palavras só quando dois nomes ficariam iguais.
  const establishmentLabels = useMemo(() => {
    // "Sem identificação" fica de fora: é uma etiqueta inteira, não um nome para encurtar.
    const known = establishmentData.filter(e => !e.alias && !isUnidentifiedName(e.raw));
    const shortened = shortLabels(known.map(k => cleanEstablishmentName(k.raw)));
    const short = new Map<string, string>(known.map((e, i) => [e.name, shortened[i]] as [string, string]));
    // sigla de 1 ou 2 letras ("SC", "AB") sozinha não diz qual é a loja: nesse caso vale o nome inteiro
    return establishmentData.map(e => {
        if (e.alias) return clip(e.alias, 24);
        if (isUnidentifiedName(e.raw)) return UNIDENTIFIED_LABEL;
        const s = short.get(e.name) || '';
        return clip(titleCase(s.replace(/[^A-Za-zÀ-ú0-9]/g, '').length <= 2 ? cleanEstablishmentName(e.raw) : s), 18);
    });
  }, [establishmentData]);

  // Timeline: escala (dia, mês ou trimestre) e poucos rótulos no eixo, conforme o período e a largura da tela
  const timelineRef = useRef<HTMLDivElement>(null);
  const timelineWidth = useElementWidth(timelineRef);
  const plotWidth = Math.max(120, timelineWidth - TL_AXIS_Y_WIDTH - TIMELINE_MARGIN_RIGHT);
  const series = useMemo(() => buildEvolution(shownReceipts, config, plotWidth), [shownReceipts, config, plotWidth]);
  const evolutionData = series.points;
  const peakIdx = useMemo(() => {
      let best = -1;
      evolutionData.forEach((p, i) => { if (p.value > 0 && (best < 0 || p.value > evolutionData[best].value)) best = i; });
      return best;
  }, [evolutionData]);
  const lastIdx = evolutionData.length - 1;
  // Pontos pequenos e finos, vazados na cor do cartão. Poucos pontos (até 12): todos. Muitos (um mês, um ano): só o pico e o último.
  const renderTimelineDot = (props: any) => {
      const { cx, cy, index } = props;
      const key = `dot-${index}`;
      const emph = index === peakIdx || index === lastIdx;
      if ((!series.showAllDots && !emph) || cx == null || cy == null) return <g key={key} />;
      return <circle key={key} className="tl-dot" cx={cx} cy={cy} r={emph ? 3 : 2.25} stroke="#DDB94B" strokeWidth={1.25} />;
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 pb-20">
      {deptSheetOpen && <DeptFilterSheet options={deptOptions} filter={deptFilter} onChange={setDeptFilter} onClose={() => setDeptSheetOpen(false)} z="z-[250]" />}
      <div ref={filterBarRef} className={`flex flex-col gap-2 md:gap-3 mb-3 md:mb-10 sticky top-0 z-[40] bg-black/60 backdrop-blur-xl py-2 ls:py-2 md:py-4 -mx-4 px-4 md:-mx-6 md:px-6 transition-[opacity,transform] duration-200 ${hideBar ? 'opacity-0 -translate-y-full pointer-events-none' : ''}`} data-hidden={hideBar ? 'true' : 'false'}>
        <div className="bg-white/[0.03] border border-white/5 rounded-2xl p-1 md:p-1.5 flex flex-wrap md:flex-nowrap ls:flex-nowrap items-center gap-y-1 md:gap-4 ls:gap-2 overflow-hidden" data-testid="filter-bar" data-open={filtersOpen ? 'true' : 'false'}>
            <div className="order-1 flex-1 md:flex-none ls:flex-none min-w-0 hidden md:flex ls:flex items-center gap-1 pl-1 pr-1 py-0.5 md:py-0 ls:py-0 md:pl-3 md:pr-3 md:border-r ls:border-r border-white/10 md:shrink-0 ls:shrink-0">
                <button type="button" onClick={() => setDeptSheetOpen(true)} data-testid="dept-filter-btn" data-active={deptActive ? 'true' : 'false'}
                    aria-haspopup="dialog" aria-label={`Categorias: ${deptLabel}. Alterar`}
                    className="min-w-0 flex-1 md:flex-none md:max-w-[200px] ls:max-w-[150px] h-8 px-2 rounded-xl flex items-center gap-2 text-left hover:bg-white/5 transition-colors">
                    <Filter className="w-4 h-4 text-luxury-gold shrink-0" />
                    <span data-testid="dept-filter-label" className={`truncate text-xs font-bold uppercase tracking-[0.08em] md:tracking-[0.08em] ls:tracking-[0.08em] ${deptActive ? 'dept-active text-luxury-gold' : 'text-zinc-300'}`}>{deptLabel}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                </button>
                {deptActive && (
                    <button type="button" onClick={() => setDeptFilter(invertDeptFilter(deptFilter))} data-testid="dept-invert"
                        title={deptFilter.mode === 'exclude' ? 'Inverter: ver só o que está tirado' : 'Inverter: voltar a tirar o que está marcado'}
                        aria-label="Inverter o filtro de categorias"
                        className="filter-chip shrink-0 w-8 h-8 flex items-center justify-center rounded-xl border bg-luxury-gold/10 text-luxury-gold border-luxury-gold/25 active:bg-luxury-gold/20">
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                )}
                {deptActive && (
                    <button type="button" onClick={() => setDeptFilter(NO_DEPT_FILTER)} data-testid="dept-clear"
                        title="Limpar: mostrar todas as categorias" aria-label="Limpar o filtro e mostrar todas as categorias"
                        className="filter-chip shrink-0 w-8 h-8 flex items-center justify-center rounded-xl border bg-luxury-gold/10 text-luxury-gold border-luxury-gold/25 active:bg-luxury-gold/20">
                        <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                )}
            </div>

            {/* Celular em pé: o período fechado vira um botão; ao tocar abre ano, meses, 7 dias e período */}
            <div className="order-1 flex md:hidden ls:hidden flex-1 min-w-0 items-center gap-1.5 pr-1">
                {!filtersOpen && hasFilters && (
                    <button type="button" onClick={resetFilters} title="Limpar filtros" aria-label="Limpar filtros" data-testid="filter-reset-collapsed"
                        className="w-8 h-8 flex items-center justify-center rounded-xl border border-white/5 text-zinc-500 active:text-luxury-gold">
                        <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                )}
                <button type="button" onClick={() => setFiltersOpen(o => !o)} aria-expanded={filtersOpen} data-testid="filter-toggle"
                    className={`h-8 pl-2.5 pr-2 rounded-xl flex items-center gap-1.5 text-xs font-bold border transition-colors ${filtersOpen ? 'bg-luxury-gold text-black border-luxury-gold' : 'filter-chip bg-luxury-gold/10 text-luxury-gold border-luxury-gold/25'}`}>
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span className="whitespace-nowrap" data-testid="filter-summary">{shortPeriod(config)}</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${filtersOpen ? 'rotate-180' : ''}`} />
                </button>
                {/* Atalho: os 4 últimos meses, um toque para ver o mês */}
                {!filtersOpen && (
                    <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar" data-testid="recent-months">
                        {[0, 1, 2, 3].map(k => {
                            const d = new Date(new Date().getFullYear(), new Date().getMonth() - k, 1);
                            const y = d.getFullYear(), m = d.getMonth();
                            const on = config.year === y && monthOn(config, m);
                            return (
                                <button key={`${y}-${m}`} type="button" data-testid={`recent-month-${k}`} aria-pressed={on}
                                    onClick={() => onConfigChange({ ...config, year: y, month: m, months: undefined, quickFilter: null })}
                                    className={`shrink-0 h-8 px-2.5 rounded-xl text-[11px] font-bold border transition-colors ${on ? 'bg-luxury-gold text-black border-luxury-gold' : 'border-white/5 text-zinc-400 active:text-luxury-gold'}`}>{MONTHS_SHORT[m]}</button>
                            );
                        })}
                    </div>
                )}
            </div>
            {/* Aberta, a categoria e o botão do período ficam sozinhos na primeira linha */}
            {filtersOpen && <div className="order-1 w-full h-0 md:hidden ls:hidden" aria-hidden="true" />}

            {config.quickFilter === 'custom' ? (
                <div className={`order-4 md:order-3 ls:order-3 w-full md:w-auto ls:w-auto md:flex-1 ls:flex-1 ${moreCls} items-center gap-1.5 px-2 md:px-4 animate-in slide-in-from-left-2`}>
                    <PeriodPicker
                        start={config.customStartDate}
                        end={config.customEndDate}
                        onChange={(from, to) => onConfigChange({ ...config, customStartDate: from, customEndDate: to })}
                        placeholder="Escolher período"
                        size="compact"
                        className="flex-1"
                        openOnMount={!config.customStartDate && !config.customEndDate}
                    />
                </div>
            ) : (
                <>
                    <div className={`order-2 flex-1 md:flex-none ls:flex-none ${moreCls} items-center gap-2 px-3 md:px-5 md:border-r ls:border-r border-white/10 shrink-0`}>
                        <CalendarDays className="w-4 h-4 text-zinc-500" />
                        <select 
                            value={config.year} 
                            onChange={(e) => onConfigChange({ ...config, year: Number(e.target.value) })} 
                            className="bg-transparent text-xs font-bold text-zinc-300 focus:outline-none cursor-pointer uppercase tracking-[0.08em]"
                        >
                            {[2024, 2025, 2026].map(y => <option key={y} value={y} className="bg-black text-white">{y}</option>)}
                        </select>
                    </div>
                    <div className={`order-4 md:order-3 ls:order-3 w-full md:w-auto ls:w-auto md:flex-1 ls:flex-1 min-w-0 ${filtersOpen ? 'grid grid-cols-7 md:flex' : 'hidden md:flex ls:flex'} items-center justify-start md:justify-between gap-1 md:gap-1 px-1 md:px-4 md:overflow-x-auto no-scrollbar`} data-testid="filter-months">
                        <button
                            onClick={() => onConfigChange({ ...config, month: null, months: undefined, quickFilter: null })}
                            className={`px-1 md:px-4 py-2 min-h-[36px] md:min-h-0 md:py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap ${yearOn(config) ? 'bg-luxury-gold text-black shadow-lg shadow-luxury-gold/20' : 'text-zinc-500 hover:text-white'}`}
                        >
                            ANUAL
                        </button>
                        {MONTHS_SHORT.map((m, idx) => (
                            <button key={m} onClick={() => pickMonth(idx)} className={`px-1 md:px-3 py-2 min-h-[36px] md:min-h-0 rounded-full text-xs font-bold transition-all ${monthOn(config, idx) ? 'bg-luxury-gold/15 text-luxury-gold' : 'text-zinc-500 hover:text-zinc-300'}`}>
                                {m}
                            </button>
                        ))}
                    </div>
                </>
            )}

            <div className={`order-3 md:order-4 ls:order-4 ${moreCls} items-center gap-1.5 md:gap-2 px-2 md:px-4 md:border-l ls:border-l border-white/10 shrink-0`}>
                <button onClick={() => onConfigChange({ ...config, quickFilter: config.quickFilter === '7d' ? null : '7d', month: null })} className={`px-3 py-1.5 md:px-4 md:py-2 rounded-xl text-xs font-bold border transition-all ${config.quickFilter === '7d' ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400' : 'border-white/5 text-zinc-500'}`}>7 DIAS</button>
                <button onClick={() => onConfigChange({ ...config, quickFilter: config.quickFilter === 'custom' ? null : 'custom', month: null })} className={`px-3 py-1.5 md:px-4 md:py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${config.quickFilter === 'custom' ? 'bg-luxury-gold text-black border-luxury-gold' : 'border-white/5 text-zinc-500'}`}><Calendar className="w-3.5 h-3.5" /> <span className="hidden sm:inline">PERÍODO</span></button>
                {hasFilters && (
                    <button
                        onClick={resetFilters}
                        title="Limpar filtros"
                        className="p-1.5 md:p-2 rounded-xl border border-white/5 text-zinc-600 hover:text-luxury-gold hover:border-luxury-gold/30 transition-all"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                )}
            </div>
        </div>
        {/* Tipo de estabelecimento (Mercado, Restaurante, Farmácia...), logo abaixo do filtro de categorias */}
        <div className="flex items-center gap-2 md:block ls:block">
            <div className="flex md:hidden ls:hidden flex-1 min-w-0 items-center gap-1" data-testid="dept-filter-row">
                <button type="button" onClick={() => setDeptSheetOpen(true)} data-testid="dept-filter-btn-m" data-active={deptActive ? 'true' : 'false'}
                    aria-haspopup="dialog" aria-label={`Categorias: ${deptLabel}. Alterar`}
                    className="min-w-0 flex-1 h-8 px-2.5 rounded-xl flex items-center gap-2 text-left bg-white/[0.03] border border-white/5 hover:bg-white/5 transition-colors">
                    <Filter className="w-4 h-4 text-luxury-gold shrink-0" />
                    <span className={`truncate text-[13px] font-semibold ${deptActive ? 'dept-active text-luxury-gold' : 'text-zinc-300'}`}>{deptActive ? deptLabel : 'Categorias'}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                </button>
                {deptActive && (
                    <button type="button" onClick={() => setDeptFilter(NO_DEPT_FILTER)} aria-label="Limpar o filtro e mostrar todas as categorias"
                        className="filter-chip shrink-0 w-8 h-8 flex items-center justify-center rounded-xl border bg-luxury-gold/10 text-luxury-gold border-luxury-gold/25 active:bg-luxury-gold/20">
                        <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                )}
            </div>
            <StoreTypeFilter receipts={periodAllTypes} className="-mt-0.5" grow />
        </div>

        {/* Item escolhido na busca: também fica sempre visível e com saída óbvia */}
        {config.item && itemSummary && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-luxury-gold/30 bg-luxury-gold/10 pl-4 pr-2 py-2" data-testid="item-filter-banner">
                <span className="text-[13px] text-zinc-200 min-w-0">
                    <span className="block truncate">Mostrando só <b className="font-semibold text-luxury-gold">{itemFilterTitle(config.item)}</b></span>
                    <span className="block text-xs text-zinc-400 tabular-nums truncate" data-testid="item-filter-summary">
                        {itemSummary.lines === 0 ? 'Nenhuma compra neste período' : `${itemSummary.lines} ${itemSummary.lines === 1 ? 'compra' : 'compras'} · ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(itemSummary.total)}`}
                    </span>
                </span>
                <button
                    onClick={() => setItemFilter(null)}
                    data-testid="item-filter-clear"
                    className="ek-pulse-3 shrink-0 px-3.5 py-1.5 rounded-full border border-luxury-gold/40 text-xs font-bold text-luxury-gold hover:bg-luxury-gold/15 transition-all"
                >
                    Ver tudo
                </button>
            </div>
        )}

        {/* Filtro de estabelecimento ligado ao tocar numa barra: fica sempre visível e com saída óbvia */}
        {config.establishment && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-luxury-gold/30 bg-luxury-gold/10 pl-4 pr-2 py-2" data-testid="est-filter-banner">
                <span className="text-[13px] text-zinc-200 min-w-0 truncate">
                    Mostrando só <b className="font-semibold text-luxury-gold">{storeLabel(config.establishment)}</b>
                </span>
                <button
                    onClick={() => onConfigChange({ ...config, establishment: null })}
                    className="shrink-0 px-3.5 py-1.5 rounded-full border border-luxury-gold/40 text-xs font-bold text-luxury-gold hover:bg-luxury-gold/15 transition-all"
                >
                    Ver tudo
                </button>
            </div>
        )}
      </div>

      <div className="relative z-30 mb-3 md:mb-8">
          <ItemSearchBox
              receipts={receipts}
              masters={masterProducts}
              selected={config.item || null}
              onSelect={(f) => setItemFilter(f)}
              placeholder="Buscar item (ex.: cebola, leite, arroz)"
              testId="item-search"
          />
      </div>

      {/* No celular esses atalhos já estão na barra de abas do rodapé */}
      <div className="hidden md:grid grid-cols-4 gap-4 mb-10">
          <ActionButton onClick={onScanClick} icon={ScanLine} label="Escanear" primary />
          <ActionButton onClick={onHistoryClick} icon={History} label="Histórico" />
          <ActionButton onClick={onReportsClick} icon={BarChart3} label="Análises" />
          <ActionButton onClick={onSettingsClick} icon={Settings} label="Ajustes" />
      </div>

      <div className="mb-10 bg-black border border-white/10 rounded-[2rem] md:rounded-[2.5rem] p-4 md:p-10 shadow-2xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-96 h-96 rounded-full pointer-events-none" style={{ background: 'radial-gradient(closest-side, rgba(212,175,55,0.10), transparent)' }} />
          <div className="flex justify-between items-center mb-2 md:mb-8 relative z-10 px-1 md:px-0">
              <div className="flex flex-col">
                  <h3 className="text-[10px] text-zinc-500 uppercase tracking-[0.1em] font-bold mb-0.5 flex items-center gap-1.5">
                      <LineChart className="w-3 h-3 text-luxury-gold" /> Evolução de Gastos
                  </h3>
                  <span className="text-lg md:text-2xl font-sans font-bold text-white tracking-tight leading-tight">Gasto dia a dia</span>
                  <span className="text-[11px] md:text-xs text-zinc-500 mt-0.5" data-testid="timeline-caption">{series.caption}</span>
              </div>
          </div>
          <div ref={timelineRef} className="tl-chart h-[176px] md:h-[280px] w-full relative z-10" data-testid="timeline-chart">
              <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={evolutionData} margin={{ top: 10, right: TIMELINE_MARGIN_RIGHT, left: 0, bottom: 2 }}>
                      <defs>
                          <linearGradient id="colorDashboard" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#DDB94B" stopOpacity={0.55}/><stop offset="55%" stopColor="#DDB94B" stopOpacity={0.22}/><stop offset="100%" stopColor="#DDB94B" stopOpacity={0.04}/>
                          </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="2 6" vertical={false} stroke="rgba(255,255,255,0.05)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} ticks={series.ticks} interval={0} tick={renderTimelineTick} height={24} />
                      <YAxis axisLine={false} tickLine={false} width={TL_AXIS_Y_WIDTH} tick={renderTimelineYTick} tickCount={4} />
                      <Tooltip content={<CustomTooltip />} cursor={{ stroke: 'rgba(212,175,55,0.3)', strokeWidth: 1, strokeDasharray: '3 4' }} />
                      <Area type="monotone" dataKey="value" stroke="#DDB94B" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" fillOpacity={1} fill="url(#colorDashboard)" isAnimationActive={false} dot={renderTimelineDot} activeDot={{ r: 3.5, stroke: '#DDB94B', strokeWidth: 1.5, className: 'tl-dot' }} />
                  </AreaChart>
              </ResponsiveContainer>
          </div>
      </div>

      {config.item && (
          <div className="mb-10" data-testid="item-price-section">
              <ItemPriceInsight items={itemHistory} title={itemFilterTitle(config.item)} periodTitle={periodLabel(config)} />
          </div>
      )}

      {groupRows.length > 0 && (() => {
          const money = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
          const k = kindSplit(groupRows);
          const sel = groupRows.find(g => g.id === groupSel) || null;
          return (
          <div className="mb-5 bg-zinc-950 border border-white/5 rounded-[2rem] md:rounded-[2.5rem] px-4 py-3.5 md:p-8 shadow-2xl" data-testid="spend-groups" data-open={spendOpen ? 'true' : 'false'}>
              <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-[13px] text-zinc-200 font-semibold tracking-tight">Tipo de gasto</h3>
                  <div className="flex items-center gap-2">
                      {groupSel && <button type="button" onClick={() => setGroupSel(null)} className="text-[11px] font-bold uppercase tracking-wide text-luxury-gold min-h-[32px]">ver tudo ✕</button>}
                      <button type="button" onClick={toggleSpend} data-testid="spend-toggle" aria-expanded={spendOpen} aria-label={spendOpen ? 'Recolher tipos de gasto' : 'Expandir tipos de gasto'}
                          className="w-8 h-8 rounded-full border border-white/10 flex items-center justify-center text-zinc-300 active:bg-white/10">
                          {spendOpen ? <MinusIcon className="w-4 h-4" /> : <PlusIcon className="w-4 h-4" />}
                      </button>
                  </div>
              </div>
              <p className="text-[12px] text-zinc-400 mb-2" data-testid="spend-kind">Essencial <span className="text-zinc-100 font-semibold tabular-nums">{money(k.essencial)} ({k.pctEssencial.toFixed(0)}%)</span> · Flexível <span className="text-zinc-100 font-semibold tabular-nums">{money(k.flexivel)} ({(100 - k.pctEssencial).toFixed(0)}%)</span></p>
              {/* recolhido a barra fica 30% mais grossa (12 → 16 px) e cada trecho é tocável */}
              <div className={`flex rounded-full overflow-hidden bg-white/5 ${spendOpen ? 'h-3 mb-2' : 'h-4 mb-1'}`} role={spendOpen ? undefined : 'group'} aria-label="Tipos de gasto">
                  {groupRows.map(g => spendOpen
                      ? <div key={g.id} style={{ width: `${g.pct}%`, background: g.color, opacity: groupSel && groupSel !== g.id ? 0.25 : 1 }} />
                      : <button key={g.id} type="button" onClick={() => setGroupSel(groupSel === g.id ? null : g.id)} aria-label={`${g.name}: ${g.pct.toFixed(0)}%`} data-testid="spend-bar-seg"
                          style={{ width: `${g.pct}%`, background: g.color, opacity: groupSel && groupSel !== g.id ? 0.25 : 1 }} className="h-full" />)}
              </div>
              {!spendOpen && (
                  <p className="text-[12px] min-h-[20px] mt-1.5 text-zinc-300" data-testid="spend-bar-label">
                      {sel
                          ? <><span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ background: sel.color }} /><span className="font-semibold text-zinc-100">{sel.name}</span> · {sel.pct.toFixed(0)}% · <span className="tabular-nums">{money(sel.value)}</span> · {sel.kind === 'essencial' ? 'essencial' : 'flexível'}</>
                          : <span className="text-zinc-500">Toque na barra para ver o tipo de gasto.</span>}
                  </p>
              )}
              {spendOpen && (
              <ul className="space-y-0.5 mt-1">
                  {groupRows.map(g => (
                      <li key={g.id}>
                          <button type="button" onClick={() => setGroupSel(groupSel === g.id ? null : g.id)} data-testid="spend-group" data-active={groupSel === g.id ? 'true' : 'false'}
                              className={`w-full flex items-center gap-3 px-3 min-h-[38px] rounded-xl text-left border transition-colors ${groupSel === g.id ? 'border-luxury-gold/60 bg-luxury-gold/10' : 'border-transparent hover:bg-white/5'}`}>
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: g.color }} />
                              <span className="min-w-0 flex-1 truncate text-[13px] text-zinc-100 font-semibold">{g.name}<span className="ml-2 text-[10px] font-normal text-zinc-500">{g.kind === 'essencial' ? 'essencial' : 'flexível'}</span></span>
                              <span className="text-[11px] text-zinc-500 shrink-0">{g.pct.toFixed(0)}%</span>
                              <span className="text-[13px] text-zinc-200 font-semibold shrink-0 tabular-nums">{money(g.value)}</span>
                          </button>
                      </li>
                  ))}
              </ul>
              )}
              {groupSel && spendOpen && <p className="mt-2 text-[11px] text-zinc-500">O gráfico de departamentos abaixo mostra só este tipo de gasto (total {money(grandTotal)}).</p>}
          </div>
          );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 mb-10">
          <div className="lg:col-span-6 bg-zinc-950 border border-white/5 rounded-[2rem] md:rounded-[2.5rem] p-4 md:p-10 min-h-[300px] md:min-h-[500px] shadow-2xl relative overflow-hidden flex flex-col items-center justify-center">
               <div className="absolute top-4 left-5 md:top-10 md:left-10 flex flex-col">
                   <h3 className="text-[13px] text-zinc-200 font-semibold tracking-tight">Gastos por Departamento</h3>
               </div>
               <div className="h-[290px] md:h-[400px] w-[calc(100%+1.5rem)] md:w-full relative mt-6 md:mt-0">
                   <InteractiveDonut
                       data={chartData}
                       centerLabel={deptActive ? 'Total filtrado' : 'Total do período'}
                       centerValue={new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(totalSpent)}
                       onSliceClick={(entry) => onCategoryClick && onCategoryClick(String(entry.name).split(' - ')[0])}
                   />
               </div>
          </div>
      {!whereOpen ? <div className="lg:col-span-6"><button type="button" onClick={toggleWhere} aria-expanded={whereOpen} data-testid="where-toggle"
          className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm font-semibold text-luxury-gold flex items-center justify-center gap-2 active:scale-[0.99]">
          {whereOpen ? 'Ocultar onde você gasta' : 'Exibir onde você gasta'}
          <svg viewBox="0 0 24 24" className={`w-4 h-4 transition-transform ${whereOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M6 9l6 6 6-6" /></svg>
      </button></div> : (
      <div className="lg:col-span-6 bg-black border border-white/10 rounded-[2rem] md:rounded-[2.5rem] p-4 md:p-8 shadow-2xl relative overflow-hidden group flex flex-col">
          <div className="absolute top-0 left-0 w-80 h-80 rounded-full pointer-events-none" style={{ background: 'radial-gradient(closest-side, rgba(59,130,246,0.10), transparent)' }} />
          <div className="relative z-10 mb-3 md:mb-6 space-y-2">
              <button type="button" onClick={toggleWhere} aria-expanded={whereOpen} data-testid="where-toggle"
          className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm font-semibold text-luxury-gold flex items-center justify-center gap-2 active:scale-[0.99]">
          {whereOpen ? 'Ocultar onde você gasta' : 'Exibir onde você gasta'}
          <svg viewBox="0 0 24 24" className={`w-4 h-4 transition-transform ${whereOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M6 9l6 6 6-6" /></svg>
      </button>
              {config.establishment && (
                  <button
                    onClick={() => onConfigChange({ ...config, establishment: null })}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-luxury-gold/10 border border-luxury-gold/30 text-luxury-gold text-[11px] font-bold uppercase tracking-wide hover:bg-luxury-gold/20 transition-all"
                  >
                      {clip(storeLabel(config.establishment), 22)} <span className="opacity-60">✕</span>
                  </button>
              )}
          </div>
          
          <div className={`relative z-10 ${whereOpen ? '' : 'hidden'}`}>
              <StoreRanking
                  rows={establishmentData.map((e, i) => ({
                      key: e.name,
                      label: storeLabel(e.name) || establishmentLabels[i] || e.raw,
                      type: e.type,
                      value: e.value,
                      muted: !e.alias && isUnidentifiedName(e.raw),
                  }))}
                  selectedKey={config.establishment || null}
                  onSelect={(key) => onConfigChange({ ...config, establishment: key })}
              />
          </div>
          
      </div>)}
      </div>

      {/* Panorama (antes em Análises): leitura do período, com os mesmos filtros do Início */}
      <div className="mt-6 md:mt-10" data-testid="home-panorama">
          <LazyMount minHeight={56}>
              <ReportsPanorama
                  receipts={panoReceipts}
                  config={config}
                  displayName={(n, c) => nameOf(n, c)}
                  collapseRest
                  collapsedHead={<DeptChipsBar receipts={receipts} filter={panoFilter} onChange={setPanoFilter} />}
                  onQuickRange={setQuickRange}
                  onSelectEstablishment={onOpenEstablishment}
                  onOpenReceipt={(id) => { const r = receipts.find(x => x.id === id); if (r) onSelectReceipt?.(r); }}
              />
          </LazyMount>
      </div>
      {/* Cabeçalho das cotações */}
      <div className="mt-8 md:mt-12 px-1" data-testid="home-market-head">
          <h2 className="text-lg md:text-xl font-sans font-bold text-white">Acompanhe os preços do mercado</h2>
          <p className="mt-1 text-xs md:text-sm text-zinc-500">Cotações de hoje por item e por loja, para você saber onde comprar mais barato.</p>
      </div>
      {/* Cotação de mercado: duas roletas (categoria e modo de ver) e as tabelas de sempre embaixo */}
      <div className="mt-4" data-testid="home-hortifruti">
          <LazyMount minHeight={320}>
              {(() => {
                  const slug = mktValue === 'HORTI' ? 'HORTIFRUTI' : compareDept ? compareDept.slug : 'ALL';
                  const isFood = (r: Receipt) => GROCERY_STORE_TYPES.has(typeOf(r.establishmentName, r.cnpj));
                  const isTransp = (i: { category?: string }) => /^transporte/i.test(String(i.category || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim());
                  // Todos: lojas de comida + os itens de Transporte (posto) das demais lojas
                  // item de "Transporte" comprado em supermercado/açougue é categoria errada (ex.: linguiça): fica fora da cotação de transporte
                  const noTransp = (r: Receipt): Receipt => ({ ...r, items: (r.items || []).filter(i => !isTransp(i)) });
                  const base = slug === 'HORTIFRUTI' ? receipts
                      : slug === 'TRANSPORTE' ? receipts.filter(r => !isFood(r))
                      : slug === 'ALL' ? receipts.map(r => (isFood(r) ? noTransp(r) : { ...r, items: (r.items || []).filter(isTransp) })).filter(r => (r.items || []).length > 0)
                      : receipts.filter(isFood);
                  return (
                      <div data-testid="home-dept-compare">
                          <ProduceCompareCard receipts={base} nameOf={(n, c) => nameOf(n, c)}
                              dept={slug} label={slug === 'HORTIFRUTI' ? 'Hortifruti' : compareDept ? compareDept.label : 'Todas as categorias'}
                              minItems={slug === 'TRANSPORTE' ? 1 : slug === 'HORTIFRUTI' ? undefined : 3}
                              center={homeCenterOf(receipts, establishments || [])}
                              catWheel={{ options: mktOptions, value: mktValue, onChange: pickMkt }} />
                      </div>
                  );
              })()}
          </LazyMount>
      </div>
      <div className="mt-6 md:mt-10">
          <LazyMount minHeight={200}>
              <MarketTickerCard receipts={receipts} center={homeCenterOf(receipts, establishments || [])} onOpen={onReportsClick} />
          </LazyMount>
      </div>

    </div>
  );
};

const ActionButton = ({ onClick, icon: Icon, label, primary }: any) => (
    <button onClick={onClick} className={`group flex flex-col items-center justify-center gap-4 p-5 sm:p-8 rounded-[2.5rem] border transition-all duration-500 shadow-xl ${primary ? 'bg-luxury-gold text-black border-luxury-gold shadow-luxury-gold/10' : 'bg-white/[0.02] border-white/10 text-zinc-500 hover:text-white hover:border-white/30'}`}>
        <div className={`p-4 rounded-2xl ${primary ? 'bg-black/10' : 'bg-white/5 group-hover:bg-white/10'}`}><Icon className="w-7 h-7" /></div>
        <span className="text-[11px] font-bold uppercase tracking-[0.1em]">{label}</span>
    </button>
);

export default Dashboard;
