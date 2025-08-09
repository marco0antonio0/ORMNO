// ormno.ts — versão simples e direta (TypeScript) com auth anônima automática
import { initializeApp, type FirebaseOptions } from "firebase/app";
import {
  getFirestore, collection, doc,
  getDoc, getDocs, addDoc, updateDoc, deleteDoc,
  type Firestore
} from "firebase/firestore";
import {
  getAuth, signInAnonymously, type Auth
} from "firebase/auth";

// --- estado interno ---
type ModelsMap = Record<string, string[]>;

const _state: {
  db: Firestore | null;
  auth: Auth | null;
  signed: boolean;
  models: ModelsMap;
} = {
  db: null,
  auth: null,
  signed: false,
  models: {},
};

// --- helper opcional pra declarar modelos ---
export function defineModel(name: string, keys: string[] = []) {
  return { name, keys };
}

// --- função util: filtra campos não declarados (se houver keys) ---
function pickAllowed<T extends Record<string, any>>(data: T, keys: string[]) {
  if (!keys || keys.length === 0) return data; // sem schema => aceita tudo
  const out: Record<string, any> = {};
  for (const k of Object.keys(data || {})) {
    if (keys.includes(k)) out[k] = (data as any)[k];
  }
  return out;
}

// --- classe principal para bootstrap e acesso por nome ---
export default class Ormno {
  /**
   * Inicializa Firebase, autentica anonimamente e registra modelos.
   * Agora é assíncrono. Use: await Ormno.init({ credenciais }, models)
   */
  static async init(
    { credenciais }: { credenciais: FirebaseOptions },
    models:
      | Array<{ name: string; keys?: string[] }>
      | Record<string, { name: string; keys?: string[] }>
  ) {
    const app = initializeApp(credenciais);
    _state.db = getFirestore(app);

    // Auth anônima automática (sem precisar email/senha)
    _state.auth = getAuth(app);
    if (!_state.signed) {
      try {
        await signInAnonymously(_state.auth);
        _state.signed = true;
      } catch (err) {
        // Se suas regras exigirem auth, esse erro impedirá acesso.
        // Se suas regras forem públicas, você pode ignorar esse catch.
        // console.warn("Falha ao autenticar anonimamente:", err);
      }
    }

    // aceita array ou objeto
    const defs = Array.isArray(models) ? models : Object.values(models || {});
    _state.models = {};
    for (const m of defs) {
      if (!m?.name) continue;
      _state.models[m.name] = Array.isArray(m.keys) ? m.keys : [];
    }
  }

  /** Retorna uma instância para a coleção informada. */
  static get(name: string) {
    if (!_state.db) throw new Error("Orma não inicializado. Use Ormno.init() primeiro (agora é async).");
    if (!_state.models[name]) {
      const list = Object.keys(_state.models).join(", ") || "(nenhum)";
      throw new Error(`Modelo "${name}" não registrado. Disponíveis: ${list}.`);
    }
    return new ormno(name);
  }

  /** Se existir exatamente um modelo registrado, retorna seu nome; senão null. */
  static soleModelName() {
    const names = Object.keys(_state.models);
    return names.length === 1 ? names[0] : null;
  }
}

// --- classe de uso cotidiano (instância CRUD de uma coleção) ---
export class ormno {
  private _db: Firestore;
  private _name: string;
  private _keys: string[];

  constructor(modelName?: string) {
    if (!_state.db) throw new Error("Orma não inicializado. Use Ormno.init() primeiro (agora é async).");

    const resolved = modelName ?? Ormno.soleModelName();
    if (!resolved) {
      throw new Error('Vários modelos registrados. Informe o nome: new ormno("users")');
    }
    if (!_state.models[resolved]) {
      const list = Object.keys(_state.models).join(", ") || "(nenhum)";
      throw new Error(`Modelo "${resolved}" não registrado. Disponíveis: ${list}.`);
    }

    this._db = _state.db;
    this._name = resolved;
    this._keys = _state.models[resolved]; // [] = sem schema => aceita tudo
  }

  async findAll() {
    const snap = await getDocs(collection(this._db, this._name));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  async findById(id: string) {
    const ref = doc(this._db, this._name, id);
    const snap = await getDoc(ref);
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  }

  async create(data: Record<string, any>) {
    const safe = pickAllowed(data, this._keys);
    const ref = await addDoc(collection(this._db, this._name), safe);
    return { id: ref.id, ...safe };
  }

  async update(id: string, data: Record<string, any>) {
    const safe = pickAllowed(data, this._keys);
    const ref = doc(this._db, this._name, id);
    await updateDoc(ref, safe);
    return this.findById(id);
  }

  async delete(id: string) {
    const ref = doc(this._db, this._name, id);
    await deleteDoc(ref);
    return true;
  }
}
