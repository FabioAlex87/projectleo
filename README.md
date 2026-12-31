# Leo e as Bolachas Perdidas

Pequeno jogo 3D feito com [Three.js](https://threejs.org/) onde ajudas o Leo a recolher **15 ossos** num jardim ao fim da tarde antes que o tempo acabe, desviando-se dos robôs patrulha.

## Como jogar

- **WASD / Setas**: Mover o Leo
- **Shift**: Correr (consome energia)
- **Espaço**: Pausar / Continuar
- **R**: Reiniciar
- **Telemóvel**: Joystick virtual no canto esquerdo e botão **CORRER** no direito

### Mecânicas

- **Combo**: Apanhar ossos em menos de 4 segundos aumenta o multiplicador até **x4**.
- **Osso dourado**: Aparece a cada 20 segundos durante 8 segundos, dando pontos extra e **+5 segundos**.
- **Robôs patrulha**: Um começa ativo e um segundo entra ao apanhar **8 ossos**. A velocidade aumenta progressivamente.
- **Recorde**: A melhor pontuação fica guardada em `localStorage`.
- **Som**: Efeitos sonoros gerados via Web Audio API com botão de silêncio no HUD.

## Executar localmente

Como o projeto usa ES Modules (`importmap`), basta servir a pasta com um servidor HTTP local:

```bash
python3 -m http.server 8000
```

Depois abre `http://localhost:8000` no browser.
