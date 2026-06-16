const socket = io()
let myNickname = ''
let isHost = false
let isDrawer = false
let roomCode = ''
let isDrawing = false
let lastX = 0
let lastY = 0
let currentColor = '#000'
let currentSize = 4

// DOM
const loginScreen = document.getElementById('loginScreen')
const lobbyScreen = document.getElementById('lobbyScreen')
const gameScreen = document.getElementById('gameScreen')
const resultScreen = document.getElementById('resultScreen')

const nicknameInput = document.getElementById('nicknameInput')
const createRoomBtn = document.getElementById('createRoomBtn')
const joinRoomBtn = document.getElementById('joinRoomBtn')
const joinArea = document.getElementById('joinArea')
const roomCodeInput = document.getElementById('roomCodeInput')
const confirmJoinBtn = document.getElementById('confirmJoinBtn')
const loginError = document.getElementById('loginError')

const roomCodeDisplay = document.getElementById('roomCodeDisplay')
const playerList = document.getElementById('playerList')
const startGameBtn = document.getElementById('startGameBtn')
const leaveRoomBtn = document.getElementById('leaveRoomBtn')

const canvas = document.getElementById('drawCanvas')
const ctx = canvas.getContext('2d')
const wordDisplay = document.getElementById('wordDisplay')
const currentWord = document.getElementById('currentWord')
const guessingHint = document.getElementById('guessingHint')
const roundInfo = document.getElementById('roundInfo')
const timerDisplay = document.getElementById('timerDisplay')
const scoreboard = document.getElementById('scoreboard')
const colorPalette = document.getElementById('colorPalette')
const brushSize = document.getElementById('brushSize')
const clearCanvasBtn = document.getElementById('clearCanvasBtn')
const chatMessages = document.getElementById('chatMessages')
const chatInput = document.getElementById('chatInput')
const sendGuessBtn = document.getElementById('sendGuessBtn')

const finalScores = document.getElementById('finalScores')
const backToLobbyBtn = document.getElementById('backToLobbyBtn')

// 登录
createRoomBtn.addEventListener('click', () => {
    const nick = nicknameInput.value.trim()
    if (!nick) { loginError.textContent = '请输入昵称'; loginError.classList.remove('hidden'); return }
    loginError.classList.add('hidden')
    myNickname = nick
    socket.emit('createRoom', nick)
})

joinRoomBtn.addEventListener('click', () => {
    joinArea.classList.toggle('hidden')
})

confirmJoinBtn.addEventListener('click', () => {
    const nick = nicknameInput.value.trim()
    const code = roomCodeInput.value.trim().toUpperCase()
    if (!nick) { loginError.textContent = '请输入昵称'; loginError.classList.remove('hidden'); return }
    if (!code) { loginError.textContent = '请输入房间号'; loginError.classList.remove('hidden'); return }
    loginError.classList.add('hidden')
    myNickname = nick
    socket.emit('joinRoom', { roomCode: code, nickname: nick })
})

// Socket events
socket.on('roomJoined', (data) => {
    roomCode = data.roomCode
    isHost = data.isHost
    loginScreen.classList.add('hidden')
    lobbyScreen.classList.remove('hidden')
    gameScreen.classList.add('hidden')
    resultScreen.classList.add('hidden')
    roomCodeDisplay.textContent = data.roomCode
    renderPlayers(data.players)
    if (isHost) { startGameBtn.classList.remove('hidden') }
    else { startGameBtn.classList.add('hidden') }
})

socket.on('playersUpdated', (players) => {
    renderPlayers(players)
    const me = players.find(p => p.id === socket.id)
    if (me && me.host) {
        isHost = true
        if (document.getElementById('lobbyScreen').classList.contains('hidden') === false) {
            startGameBtn.classList.remove('hidden')
        }
    }
})

socket.on('errorMsg', (msg) => {
    loginError.textContent = msg
    loginError.classList.remove('hidden')
})

socket.on('newRound', (data) => {
    lobbyScreen.classList.add('hidden')
    gameScreen.classList.remove('hidden')
    resultScreen.classList.add('hidden')

    roundInfo.textContent = `第 ${data.round} / ${data.totalRounds} 轮`
    timerDisplay.textContent = `⏱ ${data.timeLeft}`
    isDrawer = data.drawerId === socket.id

    if (isDrawer) {
        wordDisplay.classList.remove('hidden')
        currentWord.textContent = '等待出题...'
        guessingHint.classList.add('hidden')
    } else {
        wordDisplay.classList.add('hidden')
        guessingHint.classList.remove('hidden')
        guessingHint.textContent = `${data.drawerNickname} 正在画... 猜猜是什么！`
    }

    chatInput.disabled = isDrawer
    sendGuessBtn.disabled = isDrawer

    renderScores(data.scores)
    clearChat()
    addChatMessage('system', `第 ${data.round} 轮开始！${data.drawerNickname} 来画`)

    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
})

socket.on('yourTurn', (word) => {
    currentWord.textContent = word
    guessingHint.classList.remove('hidden')
    guessingHint.textContent = '用你的画笔表达这个词！'
})

socket.on('timerUpdate', (time) => {
    timerDisplay.textContent = `⏱ ${time}`
})

socket.on('scoreUpdate', (scores) => {
    renderScores(scores)
})

socket.on('draw', (data) => {
    if (data.type === 'line') {
        ctx.beginPath()
        ctx.moveTo(data.x1, data.y1)
        ctx.lineTo(data.x2, data.y2)
        ctx.strokeStyle = data.color
        ctx.lineWidth = data.size
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.stroke()
    }
})

socket.on('clearCanvas', () => {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
})

socket.on('chatMessage', (msg) => {
    addChatMessage(msg.type, msg.text, msg.nick)
})

socket.on('gameEnded', (data) => {
    gameScreen.classList.add('hidden')
    resultScreen.classList.remove('hidden')
    if (typeof data === 'string') {
        finalScores.innerHTML = `<p>${data}</p>`
    } else {
        const sorted = [...data].sort((a, b) => b.score - a.score)
        const medals = ['🥇', '🥈', '🥉']
        finalScores.innerHTML = sorted.map((p, i) =>
            `<div class="final-score">
                <span class="rank">${medals[i] || `#${i + 1}`}</span>
                ${p.nickname} — ${p.score} 分
            </div>`
        ).join('')
    }
})

socket.on('backToLobby', () => {
    gameScreen.classList.add('hidden')
    resultScreen.classList.add('hidden')
    lobbyScreen.classList.remove('hidden')
    chatMessages.innerHTML = ''
})

socket.on('leftRoom', () => {
    lobbyScreen.classList.add('hidden')
    gameScreen.classList.add('hidden')
    resultScreen.classList.add('hidden')
    loginScreen.classList.remove('hidden')
})

// 游戏控制
startGameBtn.addEventListener('click', () => {
    socket.emit('startGame')
})

leaveRoomBtn.addEventListener('click', () => {
    socket.emit('leaveRoom')
})

backToLobbyBtn.addEventListener('click', () => {
    socket.emit('backToLobby')
})

// Canvas 绘画
function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY,
    }
}

canvas.addEventListener('mousedown', startDraw)
canvas.addEventListener('mousemove', draw)
canvas.addEventListener('mouseup', stopDraw)
canvas.addEventListener('mouseleave', stopDraw)

canvas.addEventListener('touchstart', (e) => { e.preventDefault(); startDraw(e) })
canvas.addEventListener('touchmove', (e) => { e.preventDefault(); draw(e) })
canvas.addEventListener('touchend', (e) => { e.preventDefault(); stopDraw() })

function startDraw(e) {
    if (!isDrawer) return
    isDrawing = true
    const pos = getCanvasPos(e)
    lastX = pos.x
    lastY = pos.y
}

function draw(e) {
    if (!isDrawing || !isDrawer) return
    const pos = getCanvasPos(e)

    ctx.beginPath()
    ctx.moveTo(lastX, lastY)
    ctx.lineTo(pos.x, pos.y)
    ctx.strokeStyle = currentColor
    ctx.lineWidth = currentSize
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.stroke()

    socket.emit('draw', {
        type: 'line',
        x1: lastX, y1: lastY,
        x2: pos.x, y2: pos.y,
        color: currentColor,
        size: currentSize,
    })

    lastX = pos.x
    lastY = pos.y
}

function stopDraw() {
    isDrawing = false
}

// 工具栏
colorPalette.addEventListener('click', (e) => {
    const btn = e.target.closest('.color-btn')
    if (!btn) return
    colorPalette.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'))
    btn.classList.add('active')
    currentColor = btn.dataset.color
})

brushSize.addEventListener('input', () => {
    currentSize = parseInt(brushSize.value)
})

clearCanvasBtn.addEventListener('click', () => {
    if (!isDrawer) return
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    socket.emit('clearCanvas')
})

// 聊天和猜词
sendGuessBtn.addEventListener('click', sendGuess)
chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendGuess()
})

function sendGuess() {
    const text = chatInput.value.trim()
    if (!text) return
    socket.emit('guess', text)
    chatInput.value = ''
}

// UI helpers
function renderPlayers(players) {
    playerList.innerHTML = players.map(p =>
        `<div class="player-card">
            ${p.nickname}
            ${p.host ? '<span class="host-badge">房主</span>' : ''}
        </div>`
    ).join('')
}

function renderScores(scores) {
    scoreboard.innerHTML = scores.map(s =>
        `<span class="score-tag">${s.nickname}: ${s.score}</span>`
    ).join('')
}

function addChatMessage(type, text, nick) {
    const div = document.createElement('div')
    div.className = `chat-msg ${type}`
    if (type === 'system') {
        div.textContent = text
    } else if (type === 'correct') {
        div.innerHTML = `<span class="nick">${nick}</span> ${text}`
    } else if (type === 'guess') {
        div.innerHTML = `<span class="nick">${nick}</span>: ${text}`
    } else {
        div.innerHTML = `<span class="nick">${nick}</span>: ${text}`
    }
    chatMessages.appendChild(div)
    chatMessages.scrollTop = chatMessages.scrollHeight
}

function clearChat() {
    chatMessages.innerHTML = ''
}

// 初始化画布
ctx.fillStyle = '#fff'
ctx.fillRect(0, 0, canvas.width, canvas.height)
