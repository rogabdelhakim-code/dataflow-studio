import React from 'react';
import { BookOpen, Database, GitFork, Terminal, Sparkles, ShieldCheck, ArrowRight } from 'lucide-react';
import { useI18n } from '../i18n/i18nContext';

export const DocumentationView: React.FC = () => {
  const { language } = useI18n();

  return (
    <div className="p-8 space-y-8 max-w-4xl mx-auto overflow-y-auto">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-blue-400" />
          <span>{language === 'fr' ? 'Guide Utilisateur & Documentation' : 'User Guide & Documentation'}</span>
        </h1>
        <p className="text-slate-400 text-xs mt-1">
          {language === 'fr'
            ? 'Principes clés de DataFlow Studio, connecteurs de données, concepteur visuel et copilote IA.'
            : 'Core principles of DataFlow Studio, connectors, visual ETL engine, and AI copilot.'}
        </p>
      </div>

      <div className="space-y-6 text-xs text-slate-300 leading-relaxed">
        {/* Section 1 */}
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-400" />
            <span>1. {language === 'fr' ? 'Architecture & Connecteurs' : 'Architecture & Connectors'}</span>
          </h2>
          <p>
            {language === 'fr'
              ? 'DataFlow Studio utilise une architecture modulaire à plugins pour unifier l’accès aux bases SQL (PostgreSQL, MySQL, SQLite), NoSQL (MongoDB) et fichiers (CSV, Excel, JSON). Chaque connexion comprend un profil complet avec environnement (Local, Dev, Test, Prod) et un système de diagnostic réseau multi-étapes (DNS, socket, port, handshake, authentification).'
              : 'DataFlow Studio uses a modular plugin connector architecture unifying SQL (PostgreSQL, MySQL, SQLite), NoSQL (MongoDB), and file formats (CSV, Excel, JSON). Each connection profile features environment tagging (Local, Dev, Test, Prod) and multi-step diagnostic verification (DNS, TCP socket, port, handshake, authentication).'}
          </p>
        </div>

        {/* Section 2 */}
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <GitFork className="w-4 h-4 text-indigo-400" />
            <span>2. {language === 'fr' ? 'Concepteur ETL & Exécution' : 'Visual ETL Designer & Execution'}</span>
          </h2>
          <p>
            {language === 'fr'
              ? 'Le concepteur permet d’orchestrer des pipelines complets : Source -> Transformations (Filtrage, Renommage, Calcul, Dédoublonnage) -> Cible. Trois modes d’exécution sont disponibles :'
              : 'The ETL Designer allows you to build data pipelines: Source -> Transformations (Filtering, Renaming, Calculation, Deduplication) -> Target. Three execution modes are supported:'}
          </p>
          <ul className="list-disc list-inside space-y-1 text-slate-400 pl-2">
            <li><strong>Preview:</strong> {language === 'fr' ? 'Échantillonne 20 lignes et affiche un comparatif Avant/Après.' : 'Samples 20 rows and displays a side-by-side Before/After diff.'}</li>
            <li><strong>Dry Run:</strong> {language === 'fr' ? 'Analyse le volume sans rien écrire dans la cible (détecte doublons et nulls).' : 'Analyzes row volume without modifying target (detects duplicates and nulls).'}</li>
            <li><strong>Execute:</strong> {language === 'fr' ? 'Exécution par lots avec diffusion des métriques en temps réel.' : 'Full streaming execution with live progress reporting.'}</li>
          </ul>
        </div>

        {/* Section 3 */}
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-amber-400" />
            <span>3. {language === 'fr' ? 'Studio SQL & Sécurité' : 'SQL Studio & Safety Guard'}</span>
          </h2>
          <p>
            {language === 'fr'
              ? 'L’éditeur SQL intègre un analyseur de sécurité automatique. Toute requête contenant DROP, DELETE, TRUNCATE, ALTER ou UPDATE est interceptée et requiert une confirmation explicite de l’utilisateur avant exécution.'
              : 'The SQL Studio features an automated safety guard. Any statement containing DROP, DELETE, TRUNCATE, ALTER, or UPDATE is intercepted and requires explicit user confirmation before execution.'}
          </p>
        </div>

        {/* Section 4 */}
        <div className="p-5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-400" />
            <span>4. {language === 'fr' ? 'Copilote IA OpenRouter' : 'OpenRouter AI Copilot'}</span>
          </h2>
          <p>
            {language === 'fr'
              ? 'Le copilote IA s’intègre directement avec OpenRouter sans clé codée en dur. Les clés sont chiffrées en AES-256 localement. Le bouclier de confidentialité garantit que seuls les noms de schémas, tables et colonnes sont transmis, sans jamais envoyer le contenu des lignes.'
              : 'The AI Copilot connects directly with OpenRouter with zero hardcoded credentials. Keys are encrypted at rest with AES-256. The privacy shield ensures only schema metadata (table & column names) is transmitted, never raw row contents.'}
          </p>
        </div>
      </div>
    </div>
  );
};
