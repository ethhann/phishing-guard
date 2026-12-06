import { AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { DemoBar } from './components/DemoBar';
import { InputPanel } from './components/InputPanel';
import { RiskReport } from './components/RiskReport';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopBar } from './components/TopBar';
import { runFullAnalysis } from './lib/analyzer';
import { DEMO_SAMPLES } from './lib/demos';
import { loadApiSettings, saveApiSettings } from './lib/settings';
import {
  ApiSettings,
  DemoSample,
  FullAnalysisReport,
  InputMode,
  PipelineProgress,
} from './types/analysis';

const INITIAL_PROGRESS: PipelineProgress = {
  activeStep: null,
  completedSteps: [],
  statusMessage: '',
};

export function App() {
  const [settings, setSettings] = useState<ApiSettings>(() => loadApiSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [mode, setMode] = useState<InputMode>('text');
  const [activeDemoId, setActiveDemoId] = useState<string | null>(DEMO_SAMPLES[0].id);

  // Text mode state (default preloaded with Demo 1 so first visit is immediately clear)
  const [senderInput, setSenderInput] = useState(DEMO_SAMPLES[0].senderInput || '');
  const [subjectInput, setSubjectInput] = useState(DEMO_SAMPLES[0].subjectInput || '');
  const [bodyInput, setBodyInput] = useState(DEMO_SAMPLES[0].bodyInput || '');

  // EML mode state
  const [emlBuffer, setEmlBuffer] = useState<ArrayBuffer | undefined>(undefined);
  const [emlFilename, setEmlFilename] = useState<string | null>(null);
  const [emlSize, setEmlSize] = useState<number | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState<PipelineProgress>(INITIAL_PROGRESS);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<FullAnalysisReport | null>(null);

  const handleSaveSettings = (next: ApiSettings) => {
    setSettings(next);
    saveApiSettings(next);
  };

  const handleSelectDemo = (demo: DemoSample) => {
    setActiveDemoId(demo.id);
    setErrorMsg(null);
    setReport(null);
    setProgress(INITIAL_PROGRESS);

    if (demo.mode === 'eml' && demo.rawEml) {
      const encoded = new TextEncoder().encode(demo.rawEml);
      setMode('eml');
      setEmlBuffer(encoded.buffer);
      setEmlFilename(demo.emlFilename || 'demo.eml');
      setEmlSize(encoded.byteLength);
    } else {
      setMode('text');
      setSenderInput(demo.senderInput || '');
      setSubjectInput(demo.subjectInput || '');
      setBodyInput(demo.bodyInput || '');
    }
  };

  const handleEmlFileSelected = async (file: File) => {
    setActiveDemoId(null);
    setErrorMsg(null);
    const buffer = await file.arrayBuffer();
    setEmlBuffer(buffer);
    setEmlFilename(file.name);
    setEmlSize(file.size);
  };

  const handleClearEml = () => {
    setEmlBuffer(undefined);
    setEmlFilename(null);
    setEmlSize(null);
    setActiveDemoId(null);
  };

  const handleRunAnalysis = async () => {
    setErrorMsg(null);
    setIsAnalyzing(true);
    setProgress({ activeStep: 'parse', completedSteps: [], statusMessage: '啟動鑑識分析管線...' });

    try {
      const result = await runFullAnalysis({
        mode,
        emlBuffer,
        senderInput,
        subjectInput,
        bodyInput,
        settings,
        onProgress: setProgress,
      });
      setReport(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : '分析過程發生未知錯誤';
      setErrorMsg(message);
      setProgress(INITIAL_PROGRESS);
      if (message.includes('API Key')) {
        setSettingsOpen(true);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FA] text-[#1F2328]">
      <TopBar settings={settings} onOpenSettings={() => setSettingsOpen(true)} />

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        <DemoBar activeDemoId={activeDemoId} onSelectDemo={handleSelectDemo} />

        <InputPanel
          mode={mode}
          onModeChange={(nextMode) => {
            setMode(nextMode);
            setErrorMsg(null);
          }}
          senderInput={senderInput}
          onSenderChange={(v) => {
            setSenderInput(v);
            setActiveDemoId(null);
          }}
          subjectInput={subjectInput}
          onSubjectChange={(v) => {
            setSubjectInput(v);
            setActiveDemoId(null);
          }}
          bodyInput={bodyInput}
          onBodyChange={(v) => {
            setBodyInput(v);
            setActiveDemoId(null);
          }}
          emlFilename={emlFilename}
          emlSize={emlSize}
          onEmlFileSelected={handleEmlFileSelected}
          onClearEml={handleClearEml}
          onRunAnalysis={handleRunAnalysis}
          isAnalyzing={isAnalyzing}
          progress={progress}
        />

        {errorMsg && (
          <div className="flex items-start gap-2.5 rounded-lg border border-[#FF8182] bg-[#FFEBE9] p-4 text-xs text-[#CF222E]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <span className="font-semibold">執行中斷：</span>
              <span>{errorMsg}</span>
            </div>
          </div>
        )}

        {report && <RiskReport report={report} />}
      </main>

      {settingsOpen && (
        <SettingsDrawer
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          onSave={handleSaveSettings}
        />
      )}
    </div>
  );
}

export default App;
