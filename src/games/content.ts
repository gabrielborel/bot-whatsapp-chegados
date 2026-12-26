import { simplify } from '../text.js';

/** Palavras da forca e do anagrama, agrupadas pela dica. */
const WORDS: Record<string, string> = {
  Animal: 'tartaruga capivara elefante golfinho tamanduá papagaio crocodilo borboleta pinguim girafa rinoceronte jabuti camaleão hipopótamo',
  Comida: 'brigadeiro lasanha coxinha feijoada estrogonofe pamonha tapioca churrasco panqueca farofa moqueca pastel empadão rapadura',
  Fruta: 'abacaxi melancia jabuticaba morango maracujá goiaba framboesa carambola tangerina graviola',
  Profissão: 'bombeiro dentista motorista professor arquiteto cozinheiro eletricista jornalista marceneiro astronauta',
  Objeto: 'geladeira travesseiro ventilador tesoura lanterna mochila escada martelo telefone',
  Esporte: 'futebol natação basquete ginástica handebol esgrima boliche capoeira surfe ciclismo',
  Lugar: 'biblioteca hospital aeroporto padaria farmácia cemitério academia shopping rodoviária cachoeira',
  Eletrônica: 'resistor capacitor transistor bateria multímetro oscilador sensor protoboard indutor',
};
export const words = Object.entries(WORDS).flatMap(([hint, list]) => list.split(' ').map((word) => ({ word, hint })));

export interface Question {
  question: string;
  right: string;
  wrong: [string, string, string];
}
const q = (question: string, right: string, ...wrong: [string, string, string]): Question => ({ question, right, wrong });

export const questions: Question[] = [
  q('Qual é o maior planeta do Sistema Solar?', 'Júpiter', 'Saturno', 'Netuno', 'Terra'),
  q('Qual é o planeta mais próximo do Sol?', 'Mercúrio', 'Vênus', 'Marte', 'Terra'),
  q('Qual é a capital da Austrália?', 'Camberra', 'Sydney', 'Melbourne', 'Perth'),
  q('Qual é a capital do Canadá?', 'Ottawa', 'Toronto', 'Montreal', 'Vancouver'),
  q('Qual é a capital da Turquia?', 'Ancara', 'Istambul', 'Esmirna', 'Antália'),
  q('Qual é a capital do Acre?', 'Rio Branco', 'Porto Velho', 'Macapá', 'Boa Vista'),
  q('Qual é a capital de Sergipe?', 'Aracaju', 'Maceió', 'João Pessoa', 'Natal'),
  q('Quantos estados o Brasil tem, sem contar o Distrito Federal?', '26', '27', '25', '24'),
  q('Qual é o menor estado do Brasil em área?', 'Sergipe', 'Alagoas', 'Espírito Santo', 'Rio de Janeiro'),
  q('Em que ano o Brasil declarou independência?', '1822', '1500', '1889', '1808'),
  q('Em que ano foi proclamada a República no Brasil?', '1889', '1822', '1888', '1930'),
  q('Quem escreveu "Dom Casmurro"?', 'Machado de Assis', 'José de Alencar', 'Jorge Amado', 'Graciliano Ramos'),
  q('Quem escreveu "Capitães da Areia"?', 'Jorge Amado', 'Machado de Assis', 'Clarice Lispector', 'Érico Veríssimo'),
  q('Quem pintou a Mona Lisa?', 'Leonardo da Vinci', 'Michelangelo', 'Rafael', 'Van Gogh'),
  q('Quem pintou "Abaporu"?', 'Tarsila do Amaral', 'Anita Malfatti', 'Candido Portinari', 'Di Cavalcanti'),
  q('Qual é o símbolo químico do ouro?', 'Au', 'Ag', 'Ou', 'Fe'),
  q('Qual é o símbolo químico do sódio?', 'Na', 'So', 'S', 'Sd'),
  q('Qual gás é o mais abundante na atmosfera da Terra?', 'Nitrogênio', 'Oxigênio', 'Gás carbônico', 'Hidrogênio'),
  q('Quantos ossos tem um humano adulto, em geral?', '206', '186', '226', '306'),
  q('Qual é o maior órgão do corpo humano?', 'Pele', 'Fígado', 'Pulmão', 'Intestino'),
  q('Quantos corações tem um polvo?', '3', '1', '2', '8'),
  q('Qual é o maior animal do mundo?', 'Baleia-azul', 'Elefante-africano', 'Tubarão-baleia', 'Girafa'),
  q('Qual é o animal terrestre mais rápido?', 'Guepardo', 'Leão', 'Cavalo', 'Antílope'),
  q('Qual destes animais é um mamífero?', 'Golfinho', 'Tubarão', 'Pinguim', 'Jacaré'),
  q('Qual é o maior oceano do mundo?', 'Pacífico', 'Atlântico', 'Índico', 'Ártico'),
  q('Qual é a montanha mais alta do mundo, a partir do nível do mar?', 'Everest', 'K2', 'Aconcágua', 'Kilimanjaro'),
  q('Em que continente fica o Egito?', 'África', 'Ásia', 'Europa', 'Oceania'),
  q('Qual país tem o formato parecido com uma bota?', 'Itália', 'Grécia', 'Portugal', 'Croácia'),
  q('Qual é a moeda do Japão?', 'Iene', 'Yuan', 'Won', 'Rúpia'),
  q('Que língua se fala em Angola como idioma oficial?', 'Português', 'Francês', 'Inglês', 'Espanhol'),
  q('Quem foi o primeiro homem a pisar na Lua?', 'Neil Armstrong', 'Buzz Aldrin', 'Yuri Gagarin', 'Michael Collins'),
  q('Em que ano o homem pisou na Lua pela primeira vez?', '1969', '1959', '1972', '1965'),
  q('Quem foi o primeiro ser humano no espaço?', 'Yuri Gagarin', 'Neil Armstrong', 'John Glenn', 'Marcos Pontes'),
  q('Quem propôs a teoria da relatividade?', 'Albert Einstein', 'Isaac Newton', 'Galileu Galilei', 'Nikola Tesla'),
  q('Em que ano terminou a Segunda Guerra Mundial?', '1945', '1939', '1918', '1950'),
  q('Em que ano caiu o Muro de Berlim?', '1989', '1991', '1979', '1961'),
  q('Em que cidade o Titanic ia chegar?', 'Nova York', 'Londres', 'Boston', 'Lisboa'),
  q('Quantos jogadores de cada time ficam em campo no futebol?', '11', '10', '12', '9'),
  q('Em que ano o Brasil ganhou a primeira Copa do Mundo?', '1958', '1950', '1962', '1970'),
  q('Que país sediou a Copa do Mundo de 2002 junto com o Japão?', 'Coreia do Sul', 'China', 'Tailândia', 'Austrália'),
  q('Quantos títulos de Fórmula 1 Ayrton Senna ganhou?', '3', '2', '4', '5'),
  q('Quantos anéis tem o símbolo das Olimpíadas?', '5', '4', '6', '7'),
  q('Quanto vale o número pi, com duas casas?', '3,14', '3,41', '3,12', '3,16'),
  q('Quanto é a raiz quadrada de 144?', '12', '14', '11', '13'),
  q('Quantos lados tem um hexágono?', '6', '5', '7', '8'),
  q('Qual destes números é primo?', '29', '27', '33', '39'),
  q('Quanto vale 1010 em binário, no sistema decimal?', '10', '8', '12', '5'),
  q('Quantos bits tem um byte?', '8', '4', '16', '10'),
  q('Qual é a unidade de resistência elétrica?', 'Ohm', 'Volt', 'Ampère', 'Watt'),
  q('Qual componente armazena energia em um campo elétrico?', 'Capacitor', 'Resistor', 'Indutor', 'Diodo'),
  q('Que linguagem foi criada por Dennis Ritchie?', 'C', 'Python', 'Java', 'Pascal'),
  q('Qual animal é o mascote do Linux?', 'Pinguim', 'Raposa', 'Elefante', 'Baleia'),
  q('De que fruta é feito o vinho tradicional?', 'Uva', 'Maçã', 'Ameixa', 'Amora'),
  q('Qual é o ingrediente principal do guacamole?', 'Abacate', 'Tomate', 'Pepino', 'Ervilha'),
  q('De que país vem o sushi?', 'Japão', 'China', 'Coreia do Sul', 'Tailândia'),
  q('Quantas cordas tem um violão comum?', '6', '4', '5', '12'),
  q('Quantas teclas tem um piano comum?', '88', '76', '61', '100'),
  q('Quem compôs "Garota de Ipanema" com Vinicius de Moraes?', 'Tom Jobim', 'João Gilberto', 'Chico Buarque', 'Caetano Veloso'),
  q('Qual bruxo é o vilão da série Harry Potter?', 'Voldemort', 'Dumbledore', 'Sauron', 'Hagrid'),
  q('Quantos dias tem um ano bissexto?', '366', '365', '364', '367'),
];

export interface Riddle {
  question: string;
  answer: string;
  /** Qualquer uma destas palavras na mensagem conta como acerto. Sem acento. */
  accept: string[];
}
export const riddles: Riddle[] = [
  { question: 'O que é, o que é: quanto mais se tira, maior fica?', answer: 'O buraco', accept: ['buraco'] },
  { question: 'O que é, o que é: tem dentes mas não morde?', answer: 'O pente', accept: ['pente', 'alho', 'serrote'] },
  { question: 'O que é, o que é: tem coroa mas não é rei, tem escamas mas não é peixe?', answer: 'O abacaxi', accept: ['abacaxi'] },
  { question: 'O que é, o que é: cai em pé e corre deitado?', answer: 'A chuva', accept: ['chuva'] },
  { question: 'O que é, o que é: anda com os pés na cabeça?', answer: 'O piolho', accept: ['piolho'] },
  { question: 'O que é, o que é: quanto mais seca, mais molhada fica?', answer: 'A toalha', accept: ['toalha'] },
  { question: 'O que é, o que é: é seu, mas os outros usam mais do que você?', answer: 'O nome', accept: ['nome'] },
  { question: 'O que é, o que é: dá muitas voltas e não sai do lugar?', answer: 'O relógio', accept: ['relogio', 'ventilador', 'ponteiro'] },
  { question: 'O que é, o que é: passa pela água e não se molha?', answer: 'A sombra', accept: ['sombra'] },
  { question: 'O que é, o que é: tem pescoço mas não tem cabeça?', answer: 'A garrafa', accept: ['garrafa', 'camisa', 'camiseta'] },
  { question: 'O que é, o que é: tem asas mas não voa?', answer: 'A xícara', accept: ['xicara', 'bule'] },
  { question: 'O que é, o que é: quando a gente fala o nome dele, ele some?', answer: 'O silêncio', accept: ['silencio'] },
  { question: 'O que é, o que é: tem cidades mas não tem casas, tem rios mas não tem água?', answer: 'O mapa', accept: ['mapa'] },
  { question: 'O que é, o que é: sobe e desce mas não sai do lugar?', answer: 'A escada', accept: ['escada'] },
  { question: 'O que é, o que é: tem cabeça e tem dente, mas não é bicho nem gente?', answer: 'O alho', accept: ['alho'] },
  { question: 'O que é, o que é: nasce grande e morre pequeno?', answer: 'O lápis', accept: ['lapis', 'vela', 'sabonete', 'giz'] },
  { question: 'O que é, o que é: enche a casa inteira, mas não enche a mão?', answer: 'O botão', accept: ['botao'] },
  { question: 'O que é, o que é: tem orelhas mas não ouve?', answer: 'O livro', accept: ['livro'] },
  { question: 'O que é, o que é: a gente quebra antes de usar?', answer: 'O ovo', accept: ['ovo'] },
  { question: 'O que é, o que é: viaja o mundo todo sem sair do canto?', answer: 'O selo', accept: ['selo'] },
  { question: 'Qual é o céu que não tem estrelas?', answer: 'O céu da boca', accept: ['boca'] },
  { question: 'O que tem no meio do ovo?', answer: 'A letra V', accept: ['v'] },
  { question: 'Qual é o mês em que as pessoas dormem menos?', answer: 'Fevereiro, que tem menos dias', accept: ['fevereiro'] },
];

const COUNTRY_CODES =
  'BR AR UY PY CL PE CO VE EC BO MX US CA CU JM PA CR PT ES FR IT DE GB IE NL BE CH AT SE NO FI DK IS PL UA RU GR TR HR CZ HU RO EG MA NG ZA AO MZ KE GH SN CM DZ JP CN KR KP IN PK TH VN PH ID AU NZ SA IR IQ IL LB AE QA';
const COUNTRY_ALIASES: Record<string, string[]> = {
  US: ['eua', 'usa'],
  GB: ['inglaterra', 'gra-bretanha'],
  NL: ['holanda'],
  CZ: ['republica tcheca', 'republica checa'],
  AE: ['emirados', 'emirados arabes'],
};
const countryName = new Intl.DisplayNames(['pt-BR'], { type: 'region' });

export const countries = COUNTRY_CODES.split(' ').map((code) => {
  const name = countryName.of(code)!;
  return {
    name,
    flag: String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)),
    accept: [simplify(name), ...(COUNTRY_ALIASES[code] ?? [])],
  };
});

export const STOP_LETTERS = [...'ABCDEFGILMNOPRSTV'];
export const STOP_THEMES = [
  'Nome', 'Animal', 'Fruta', 'Cidade', 'País', 'Comida', 'Objeto', 'Cor', 'Profissão', 'Marca', 'Filme ou série',
  'Cantor ou banda', 'Parte do corpo', 'Desculpa pra faltar', 'Coisa que tem na geladeira', 'Xingamento leve',
];
