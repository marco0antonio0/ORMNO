# ormno

**ormno** é um ORM minimalista para **Firestore** com **autenticação anônima automática**, pensado para ser simples de usar em **NestJS** (ou qualquer app Node/TS).  
Ele fornece uma API CRUD curta e direta, com um “schema” opcional definido apenas pelos **nomes de campos** que você permite salvar.

## ✨ Recursos

- **Login anônimo automático** (habilite Anonymous Sign-in no Firebase Auth).
- **Schema por nomes de campos** (opcional): `defineModel('users', ['nome', 'email'])` → qualquer chave fora dessa lista é descartada em runtime.
- **API CRUD minimalista**: `findAll`, `findById`, `create`, `update`, `delete`.
- **Funciona no Browser e no Node** (ver seção Node vs Browser).
- **Integra bem com NestJS** via um módulo de inicialização (`OrmnoModule`).

---

## 📦 Instalação

```bash
npm install ormno
```

> Dica: o pacote exporta TypeScript. O consumidor (seu projeto Nest/Node/Browser) compila o código no build final. Não é preciso “buildar” o ormno separadamente.

---

## 🧰 Requisitos do Firebase (uma vez por projeto)

1) **Criar um projeto Firebase** (se ainda não tiver).

2) **Ativar Cloud Firestore**:
   - Firebase Console → Firestore Database → Create/Enable.

3) **Pegar as credenciais Web** (o “firebaseConfig”):
   - Firebase Console → Project settings → “Your apps” → Web app → Copie o objeto com `apiKey`, `authDomain`, `projectId`, etc.

---

## 🔐 Regras de Segurança do Firestore

Para desenvolvimento, a recomendação segura é permitir acesso apenas a **usuários autenticados** (o login anônimo conta como `request.auth != null`):

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function isSignedIn() { return request.auth != null; }

    // Exemplo global (todas coleções exigem auth):
    match /{document=**} {
      allow read, write: if isSignedIn();
    }
  }
}
```

> Para **testes rápidos**, você pode abrir tudo com `allow read, write: if true;` e depois voltar para a regra acima. **Nunca use `if true` em produção**.

Se quiser restringir por coleção, troque o bloco global por coleções específicas:

```javascript
match /users/{docId} {
  allow read, write: if isSignedIn();
}
match /products/{docId} {
  allow read, write: if isSignedIn();
}
```

---

## 🚀 Uso Rápido (sem NestJS)

```ts
import { Ormno, defineModel } from "ormno";

const firebaseConfig = {
  apiKey: "...",
  authDomain: "...",
  projectId: "...",
  storageBucket: "...",
  messagingSenderId: "...",
  appId: "..."
};

// 1) Inicializa (faz login anônimo automaticamente)
await Ormno.init(
  { credenciais: firebaseConfig },
  [
    defineModel("users", ["nome", "email"]),
    defineModel("products", ["nome", "preco"]),
  ]
);

// 2) Pega um model e usa CRUD
const Users = Ormno.get("users");

await Users.create({ nome: "Marco", email: "marco@example.com", extra: 123 });
// "extra" será ignorado porque não está no schema

const todos = await Users.findAll();
const um = await Users.findById("docId");
await Users.update("docId", { nome: "Novo Nome" });
await Users.delete("docId");
```

---

## 🧩 Integração com NestJS (recomendado)

### 1) `ormno.module.ts` — módulo de inicialização

```ts
import { Module, DynamicModule, OnModuleInit, Inject, Injectable } from "@nestjs/common";
import { Ormno } from "ormno";
import type { FirebaseOptions } from "firebase/app";

export const ORMNO_MODULE_OPTIONS = "ORMNO_MODULE_OPTIONS";

export interface OrmnoModuleOptions {
  credenciais: FirebaseOptions;
  models: Array<{ name: string; keys?: string[] }>;
}

@Injectable()
class OrmnoInitializerService implements OnModuleInit {
  constructor(@Inject(ORMNO_MODULE_OPTIONS) private readonly opts: OrmnoModuleOptions) {}

  async onModuleInit() {
    await Ormno.init({ credenciais: this.opts.credenciais }, this.opts.models);
  }
}

@Module({})
export class OrmnoModule {
  static forRoot(
    credenciais: FirebaseOptions,
    models: Array<{ name: string; keys?: string[] }>
  ): DynamicModule {
    return {
      module: OrmnoModule,
      global: true,
      providers: [
        { provide: ORMNO_MODULE_OPTIONS, useValue: { credenciais, models } as OrmnoModuleOptions },
        OrmnoInitializerService,
      ],
      exports: [],
    };
  }
}
```

### 2) `ormno.config.ts` — credenciais e modelos

```ts
import { defineModel } from "ormno";

export const firebaseConfig = {
  apiKey: "SUA_API_KEY",
  authDomain: "SEU_PROJECT.firebaseapp.com",
  projectId: "SEU_PROJECT",
  storageBucket: "SEU_PROJECT.appspot.com",
  messagingSenderId: "SENDER_ID",
  appId: "APP_ID",
};

export const ormnoModels = [
  defineModel("users", ["nome", "email"]),
  defineModel("products", ["nome", "preco"]),
];
```

> Dica: você pode ler essas chaves do `.env` e montar o objeto `firebaseConfig` dinamicamente.

### 3) `app.module.ts` — plugando o módulo

```ts
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { OrmnoModule } from './config/ormno.module';
import { firebaseConfig, ormnoModels } from './config/ormno.config';

@Module({
  imports: [
    OrmnoModule.forRoot(firebaseConfig, ormnoModels)
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

### 4) `app.controller.ts` — exemplo CRUD completo

```ts
import { Controller, Get, Post, Patch, Delete, Param, Body } from '@nestjs/common';
import { Ormno } from 'ormno';

// DTOs simples
class CreateUserDto { nome!: string; email!: string; }
class UpdateUserDto { nome?: string; email?: string; }

@Controller()
export class AppController {
  // Lazy getter: só resolve Ormno.get depois do init
  private get users() { return Ormno.get('users'); }

  @Get('users')
  async listUsers() { return this.users.findAll(); }

  @Get('users/:id')
  async getUser(@Param('id') id: string) { return this.users.findById(id); }

  @Post('users')
  async createUser(@Body() dto: CreateUserDto) { return this.users.create(dto as any); }

  @Patch('users/:id')
  async updateUser(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(id, dto as any);
  }

  @Delete('users/:id')
  async deleteUser(@Param('id') id: string) {
    await this.users.delete(id);
    return { ok: true };
  }
}
```

---

## 🧪 Testando com Insomnia/Postman

### Criar
```
POST http://localhost:3000/users
Content-Type: application/json

{
  "nome": "Marco",
  "email": "marco@example.com"
}
```

### Listar
```
GET http://localhost:3000/users
```

### Buscar por ID
```
GET http://localhost:3000/users/<DOC_ID>
```

### Atualizar
```
PATCH http://localhost:3000/users/<DOC_ID>
Content-Type: application/json

{ "nome": "Marco Antonio" }
```

### Deletar
```
DELETE http://localhost:3000/users/<DOC_ID>
```

---

## 🌐 Node vs Browser

- **Browser**: funciona direto (o SDK Web do Firebase foi feito pra isso).
- **Node 18+**: funciona direto (Node já tem `globalThis.fetch`).
- **Node < 18**: adicione polyfill **antes** do `Ormno.init`:

```ts
const { fetch, Headers, Request, Response } = await import('undici');
(globalThis as any).fetch = fetch as any;
(globalThis as any).Headers = Headers as any;
(globalThis as any).Request = Request as any;
(globalThis as any).Response = Response as any;
```

---

## 🛠️ Dicas e Problemas Comuns

**Erro:** `Missing or insufficient permissions.`  
✔ Verifique:
- Regras do Firestore permitem `request.auth != null`? (ou abriu para testes)  
- Anonymous Sign-in **habilitado** no Firebase Auth?  
- O `await Ormno.init(...)` realmente rodou **antes** de `Ormno.get()`? (no Nest, use o lazy getter ou o provider assíncrono como acima)

**Erro:** `fetch is not defined` no Node  
✔ Use Node 18+ ou adicione o polyfill com `undici` como mostrado acima.

**Corrida de inicialização no Nest**  
✔ Não chame `Ormno.get()` no constructor do controller. Use **lazy getter** (como no exemplo) ou garanta a inicialização via **provider assíncrono** no módulo.

---

## 📚 API do ormno

### `defineModel(name: string, keys?: string[])`
Declara um modelo (coleção) e, opcionalmente, **quais chaves são persistidas**.  
Chaves fora dessa lista são **ignoradas** em `create/update`.

### `await Ormno.init({ credenciais }, models)`
Inicializa o Firebase, faz **login anônimo** e registra os modelos.  
`models` pode ser um array de `defineModel(...)` ou um objeto equivalente.

### `Ormno.get(name)`
Obtém uma instância CRUD para a coleção `name` (deve ter sido registrada no `init`).

### Métodos CRUD
- `findAll()` → `Array<{ id: string; ...dados }>`
- `findById(id)` → `{ id, ...dados } | null`
- `create(data)` → `{ id, ...dadosSalvos }` (dados filtrados por `keys`)
- `update(id, data)` → `{ id, ...dadosAtualizados } | null`
- `delete(id)` → `true`

---

## 📝 Licença

MIT © **Marco Antonio da Silva Mesquita**